package com.myoscope.myoscope

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothHeadset
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AutomaticGainControl
import android.media.audiofx.Equalizer
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.util.Log
import androidx.core.content.ContextCompat
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.PI

/**
 * Stethoscope audio over Bluetooth headset (HFP) + SCO, following the legacy
 * MyoScope app (LiveMonitor.kt, RecordingFragment.kt).
 *
 * - Capture thread: AudioRecord on the SCO input. Sends the ORIGINAL PCM to
 *   Dart and hands a copy to the playback queue. Never waits for either.
 * - Playback thread: legacy playback processing (band-pass, gain, soft clip,
 *   smoothing) applied to the speaker copy only, then AudioTrack. A slow or
 *   failed playback never blocks capture: the bounded queue drops old buffers.
 *
 * NOT TESTED ON HARDWARE: written without an Android SDK or stethoscope.
 * Logs never contain audio data.
 */
class StethoscopeAudioBridge(private val context: Context, messenger: BinaryMessenger) :
    MethodChannel.MethodCallHandler {

    companion object {
        private const val TAG = "StethoscopeAudio"
        private const val SCO_TIMEOUT_MS = 8000L // legacy
        private const val SCO_SETTLE_DELAY_MS = 1500L // legacy (Oppo/Realme fix)
        private const val SCO_ALREADY_ON_DELAY_MS = 500L // legacy fast path
        private const val SCO_DISCONNECT_GRACE_MS = 3000L // legacy
        private const val PLAYBACK_QUEUE_BUFFERS = 16
        /** Unsent chunks to Dart before capture is stopped with an error. */
        private const val MAX_PENDING_CHUNKS = 200
    }

    private val main = Handler(Looper.getMainLooper())
    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val adapter: BluetoothAdapter? =
        (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

    private val methods = MethodChannel(messenger, "myoscope/bluetooth_audio")
    private val pcmChannel = EventChannel(messenger, "myoscope/bluetooth_audio/pcm")
    private val eventsChannel = EventChannel(messenger, "myoscope/bluetooth_audio/events")
    private var pcmSink: EventChannel.EventSink? = null
    private var eventsSink: EventChannel.EventSink? = null

    private var headset: BluetoothHeadset? = null
    private var selected: BluetoothDevice? = null

    // Start sequence
    private var pendingStart: MethodChannel.Result? = null
    private var scoRequestedAt = 0L
    private var scoTimeout: Runnable? = null
    private var scoReceiverRegistered = false
    private var sampleRate = 16000

    // Audio
    @Volatile private var running = false
    @Volatile private var muted = false
    private var record: AudioRecord? = null
    private var track: AudioTrack? = null
    private var equalizer: Equalizer? = null
    private var captureThread: Thread? = null
    private var playbackThread: Thread? = null
    private val playbackQueue = ArrayBlockingQueue<ShortArray>(PLAYBACK_QUEUE_BUFFERS)
    private val pendingChunks = AtomicInteger(0)

    init {
        methods.setMethodCallHandler(this)
        pcmChannel.setStreamHandler(object : EventChannel.StreamHandler {
            override fun onListen(arguments: Any?, events: EventChannel.EventSink?) { pcmSink = events }
            override fun onCancel(arguments: Any?) { pcmSink = null }
        })
        eventsChannel.setStreamHandler(object : EventChannel.StreamHandler {
            override fun onListen(arguments: Any?, events: EventChannel.EventSink?) { eventsSink = events }
            override fun onCancel(arguments: Any?) { eventsSink = null }
        })
        openHeadsetProxy()
    }

    // ------------------------------------------------------------------ API

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        try {
            when (call.method) {
                "checkAvailability" -> result.success(availability())
                "listDevices" -> result.success(listDevices())
                "connect" -> connect(call.argument<String>("id"), result)
                "disconnect" -> { disconnect(); result.success(null) }
                "startAudio" -> startAudio(
                    call.argument<Int>("sampleRate") ?: 16000,
                    call.argument<Int>("channels") ?: 1,
                    result,
                )
                "stopAudio" -> { stopAudio(); result.success(null) }
                "setMuted" -> {
                    muted = call.argument<Boolean>("muted") ?: false
                    if (running) emitPlayback(if (muted) "muted" else "playing")
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        } catch (e: SecurityException) {
            result.error("permission", "Missing Bluetooth or microphone permission", null)
        }
    }

    private fun hasPermission(p: String) =
        ContextCompat.checkSelfPermission(context, p) == PackageManager.PERMISSION_GRANTED

    private fun hasBluetoothPermission() =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || hasPermission(Manifest.permission.BLUETOOTH_CONNECT)

    private fun availability(): String {
        val a = adapter ?: return "unsupported"
        if (!hasBluetoothPermission() || !hasPermission(Manifest.permission.RECORD_AUDIO)) return "permission"
        return if (a.isEnabled) "ready" else "disabled"
    }

    @SuppressLint("MissingPermission")
    private fun listDevices(): List<Map<String, Any?>> {
        val a = adapter ?: return emptyList()
        if (!hasBluetoothPermission()) throw SecurityException()
        val connected = headset?.connectedDevices.orEmpty().map { it.address }.toSet()
        return a.bondedDevices.orEmpty().map {
            mapOf("id" to it.address, "name" to it.name, "connected" to (it.address in connected))
        }
    }

    @SuppressLint("MissingPermission")
    private fun connect(id: String?, result: MethodChannel.Result) {
        if (!hasBluetoothPermission()) throw SecurityException()
        val device = headset?.connectedDevices.orEmpty().firstOrNull { it.address == id }
        if (device == null) {
            result.error("device_not_connected", "The device's headset link is not connected", null)
            return
        }
        // Legacy: make it the active headset via the hidden API. Best effort.
        try {
            BluetoothHeadset::class.java
                .getMethod("setActiveDevice", BluetoothDevice::class.java)
                .invoke(headset, device)
        } catch (e: Exception) {
            Log.w(TAG, "setActiveDevice unavailable: ${e.javaClass.simpleName}")
        }
        selected = device
        result.success(null)
    }

    private fun disconnect() {
        stopAudio()
        selected = null
        @Suppress("DEPRECATION")
        if (audioManager.isBluetoothScoOn) audioManager.stopBluetoothSco()
        audioManager.mode = AudioManager.MODE_NORMAL
        unregisterScoReceiver()
    }

    // ------------------------------------------------------- start sequence

    private fun startAudio(rate: Int, channels: Int, result: MethodChannel.Result) {
        if (channels != 1) {
            result.error("audio_input_failed", "Only mono capture is supported", null)
            return
        }
        if (!hasPermission(Manifest.permission.RECORD_AUDIO)) {
            result.error("permission", "Microphone permission is required", null)
            return
        }
        if (selected == null) {
            result.error("device_not_connected", "No device selected", null)
            return
        }
        stopAudio()
        sampleRate = rate
        pendingStart = result
        registerScoReceiver()
        audioManager.mode = AudioManager.MODE_IN_COMMUNICATION

        @Suppress("DEPRECATION")
        if (audioManager.isBluetoothScoOn) {
            main.postDelayed({ beginCapture() }, SCO_ALREADY_ON_DELAY_MS)
            return
        }
        scoRequestedAt = System.currentTimeMillis()
        @Suppress("DEPRECATION")
        audioManager.startBluetoothSco()
        scoTimeout = Runnable {
            failStart("audio_input_unavailable", "Bluetooth audio (SCO) did not connect in time")
        }.also { main.postDelayed(it, SCO_TIMEOUT_MS) }
    }

    private val scoReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            when (intent?.getIntExtra(AudioManager.EXTRA_SCO_AUDIO_STATE, -1)) {
                AudioManager.SCO_AUDIO_STATE_CONNECTED -> {
                    if (pendingStart == null) return
                    scoTimeout?.let { main.removeCallbacks(it) }
                    scoTimeout = null
                    main.postDelayed({ beginCapture() }, SCO_SETTLE_DELAY_MS)
                }
                AudioManager.SCO_AUDIO_STATE_DISCONNECTED -> {
                    // Some phones report DISCONNECTED right after the request.
                    if (pendingStart != null &&
                        System.currentTimeMillis() - scoRequestedAt < SCO_DISCONNECT_GRACE_MS) return
                    if (pendingStart != null) {
                        failStart("audio_input_unavailable", "Bluetooth audio (SCO) disconnected")
                    } else if (running) {
                        captureFailed("Bluetooth audio (SCO) disconnected")
                    }
                }
            }
        }
    }

    private fun registerScoReceiver() {
        if (scoReceiverRegistered) return
        ContextCompat.registerReceiver(
            context, scoReceiver,
            IntentFilter(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED),
            ContextCompat.RECEIVER_EXPORTED,
        )
        scoReceiverRegistered = true
    }

    private fun unregisterScoReceiver() {
        if (!scoReceiverRegistered) return
        try { context.unregisterReceiver(scoReceiver) } catch (_: Exception) {}
        scoReceiverRegistered = false
    }

    private fun failStart(code: String, message: String) {
        scoTimeout?.let { main.removeCallbacks(it) }
        scoTimeout = null
        val r = pendingStart ?: return
        pendingStart = null
        releaseAudio()
        r.error(code, message, null)
    }

    // ----------------------------------------------------------- capture

    @SuppressLint("MissingPermission")
    private fun beginCapture() {
        val result = pendingStart ?: return
        val minRecord = AudioRecord.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val minTrack = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
        if (minRecord <= 0) {
            failStart("audio_input_failed", "$sampleRate Hz capture is not supported")
            return
        }
        val bufferBytes = maxOf(minRecord, minTrack)

        val rec = createRecord(MediaRecorder.AudioSource.UNPROCESSED, bufferBytes)
            ?: createRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, bufferBytes)
            ?: createRecord(MediaRecorder.AudioSource.MIC, bufferBytes)
        if (rec == null) {
            failStart("audio_input_failed", "Audio input could not be opened")
            return
        }
        audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS)
            .firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }
            ?.let { rec.setPreferredDevice(it) }
        disableEnhancers(rec.audioSessionId)

        try {
            rec.startRecording()
        } catch (e: IllegalStateException) {
            rec.release()
            failStart("audio_input_failed", "Audio input could not start")
            return
        }
        if (rec.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
            rec.release()
            failStart("audio_input_failed", "Audio input could not start")
            return
        }

        record = rec
        running = true
        pendingChunks.set(0)
        playbackQueue.clear()
        pendingStart = null
        startPlayback(bufferBytes) // failure here does not stop capture

        val samples = bufferBytes / 2
        captureThread = Thread({ captureLoop(rec, samples) }, "myoscope-capture").also { it.start() }
        result.success(null)
    }

    private fun createRecord(source: Int, bufferBytes: Int): AudioRecord? = try {
        @SuppressLint("MissingPermission")
        val r = AudioRecord.Builder()
            .setAudioSource(source)
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                    .build(),
            )
            .setBufferSizeInBytes(bufferBytes * 2)
            .build()
        if (r.state == AudioRecord.STATE_INITIALIZED) r else { r.release(); null }
    } catch (e: Exception) {
        null
    }

    private fun disableEnhancers(sessionId: Int) {
        // Legacy: keep the signal as captured.
        try { if (AutomaticGainControl.isAvailable()) AutomaticGainControl.create(sessionId)?.enabled = false } catch (_: Exception) {}
        try { if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(sessionId)?.enabled = false } catch (_: Exception) {}
        try { if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(sessionId)?.enabled = false } catch (_: Exception) {}
    }

    private fun captureLoop(rec: AudioRecord, samples: Int) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val buffer = ShortArray(samples)
        while (running) {
            val read = rec.read(buffer, 0, buffer.size)
            if (!running) break
            if (read < 0) {
                main.post { captureFailed("Audio input read error ($read)") }
                break
            }
            if (read == 0) continue
            val chunk = buffer.copyOf(read)

            // Playback copy: never block. Drop the oldest when full.
            if (!playbackQueue.offer(chunk)) {
                playbackQueue.poll()
                playbackQueue.offer(chunk)
            }

            // Original PCM to Dart (little-endian 16-bit).
            if (pendingChunks.incrementAndGet() > MAX_PENDING_CHUNKS) {
                main.post { captureFailed("The app could not keep up with the audio") }
                break
            }
            val bytes = ByteArray(read * 2)
            for (i in 0 until read) {
                val v = chunk[i].toInt()
                bytes[i * 2] = (v and 0xFF).toByte()
                bytes[i * 2 + 1] = (v shr 8).toByte()
            }
            main.post {
                pendingChunks.decrementAndGet()
                if (running) pcmSink?.success(bytes)
            }
        }
    }

    private fun captureFailed(message: String) {
        if (!running) return
        Log.w(TAG, "Capture stopped: $message")
        releaseAudio()
        pcmSink?.error("audio_input_failed", message, null)
    }

    // ---------------------------------------------------------- playback

    private fun startPlayback(bufferBytes: Int) {
        val t = try {
            AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build(),
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                )
                .setBufferSizeInBytes(bufferBytes)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()
        } catch (e: Exception) {
            null
        }
        if (t == null || t.state != AudioTrack.STATE_INITIALIZED) {
            t?.release()
            emitPlayback("failed")
            return
        }
        routeOutput(t)
        try {
            equalizer = Equalizer(0, t.audioSessionId).apply {
                enabled = true
                val band = getBand(60000) // legacy low-band boost
                setBandLevel(band, bandLevelRange[1])
            }
        } catch (_: Exception) {}
        track = t
        try {
            t.play()
        } catch (e: IllegalStateException) {
            emitPlayback("failed")
            return
        }
        emitPlayback(if (muted) "muted" else "playing")
        playbackThread = Thread({ playbackLoop(t) }, "myoscope-playback").also { it.start() }
    }

    /** Legacy: wired headset if present, otherwise the built-in speaker. */
    private fun routeOutput(t: AudioTrack) {
        val outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        val wired = outputs.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                it.type == AudioDeviceInfo.TYPE_USB_HEADSET
        }
        val target = wired ?: outputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
        target?.let { t.setPreferredDevice(it) }
    }

    private fun playbackLoop(t: AudioTrack) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val dsp = LegacyPlaybackDsp(sampleRate)
        try {
            while (running) {
                val chunk = playbackQueue.poll(200, TimeUnit.MILLISECONDS) ?: continue
                val out = dsp.process(chunk) // keep filter state continuous
                if (muted) continue
                val written = t.write(out, 0, out.size)
                if (written < 0) throw IllegalStateException("AudioTrack write $written")
            }
        } catch (e: InterruptedException) {
            // stopping
        } catch (e: Exception) {
            Log.w(TAG, "Playback stopped: ${e.javaClass.simpleName}")
            main.post { if (running) emitPlayback("failed") }
        }
    }

    // ------------------------------------------------------------ teardown

    private fun stopAudio() {
        if (pendingStart != null) failStart("audio_input_failed", "Start cancelled")
        val wasRunning = running
        releaseAudio()
        if (wasRunning) emitPlayback("inactive")
        // Legacy keeps SCO on between sessions; it is released in disconnect().
    }

    private fun releaseAudio() {
        running = false
        captureThread?.let { try { it.join(500) } catch (_: InterruptedException) {} }
        playbackThread?.interrupt()
        playbackThread?.let { try { it.join(500) } catch (_: InterruptedException) {} }
        captureThread = null
        playbackThread = null
        try { record?.stop() } catch (_: Exception) {}
        record?.release()
        record = null
        try { equalizer?.release() } catch (_: Exception) {}
        equalizer = null
        try { track?.stop() } catch (_: Exception) {}
        track?.release()
        track = null
        playbackQueue.clear()
    }

    private fun emitPlayback(status: String) {
        eventsSink?.success(mapOf("type" to "playback", "status" to status))
    }

    // ---------------------------------------------------- headset tracking

    private fun openHeadsetProxy() {
        adapter?.getProfileProxy(context, object : BluetoothProfile.ServiceListener {
            override fun onServiceConnected(profile: Int, proxy: BluetoothProfile?) {
                if (profile == BluetoothProfile.HEADSET) headset = proxy as? BluetoothHeadset
            }
            override fun onServiceDisconnected(profile: Int) {
                if (profile == BluetoothProfile.HEADSET) headset = null
            }
        }, BluetoothProfile.HEADSET)
    }

    private val headsetReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            val state = intent?.getIntExtra(BluetoothProfile.EXTRA_STATE, -1)
            if (state != BluetoothProfile.STATE_DISCONNECTED) return
            @Suppress("DEPRECATION")
            val device = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)
            val current = selected ?: return
            if (device?.address != current.address) return
            selected = null
            if (running) captureFailed("The stethoscope disconnected")
            eventsSink?.success(mapOf("type" to "disconnected"))
        }
    }

    // Declared after headsetReceiver: Kotlin initialises in file order.
    init {
        val filter = IntentFilter(BluetoothHeadset.ACTION_CONNECTION_STATE_CHANGED)
        ContextCompat.registerReceiver(context, headsetReceiver, filter, ContextCompat.RECEIVER_EXPORTED)
    }

    fun dispose() {
        disconnect()
        try { context.unregisterReceiver(headsetReceiver) } catch (_: Exception) {}
        headset?.let { adapter?.closeProfileProxy(BluetoothProfile.HEADSET, it) }
        methods.setMethodCallHandler(null)
        pcmChannel.setStreamHandler(null)
        eventsChannel.setStreamHandler(null)
    }
}

/**
 * Playback-only processing copied from the legacy LiveMonitor: two cascaded
 * one-pole low-pass/high-pass stages (25–100 Hz, gain 2), ×8 gain, soft clip
 * above 0.6 and smoothing. Never applied to the recorded audio.
 */
class LegacyPlaybackDsp(sampleRate: Int, private val volume: Float = 1.0f) {
    private val alphaLow: Float
    private val alphaHigh: Float
    private var lp1 = 0f; private var hp1 = 0f; private var hpIn1 = 0f
    private var lp2 = 0f; private var hp2 = 0f; private var hpIn2 = 0f
    private var previous = 0

    init {
        val dt = 1f / sampleRate
        val rcLow = 1f / (2f * PI.toFloat() * 100f)
        alphaLow = dt / (rcLow + dt)
        val rcHigh = 1f / (2f * PI.toFloat() * 25f)
        alphaHigh = rcHigh / (rcHigh + dt)
    }

    fun process(input: ShortArray): ShortArray {
        val out = ShortArray(input.size)
        for (i in input.indices) {
            lp1 += alphaLow * (input[i].toFloat() - lp1)
            hp1 = alphaHigh * (hp1 + lp1 - hpIn1)
            hpIn1 = lp1
            lp2 += alphaLow * (hp1 - lp2)
            hp2 = alphaHigh * (hp2 + lp2 - hpIn2)
            hpIn2 = lp2
            val filtered = (hp2 * 2f).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())

            var x = filtered * volume * 8f / Short.MAX_VALUE
            if (x > 0.6f) {
                val d = x - 0.6f
                x = 0.6f + d / (1f + d * d)
            } else if (x < -0.6f) {
                val d = x + 0.6f
                x = -0.6f + d / (1f + d * d)
            }
            var v = (x * Short.MAX_VALUE).toInt()
            v = (previous * 0.85f + v * 0.15f).toInt()
            previous = v
            out[i] = v.coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
        }
        return out
    }
}
