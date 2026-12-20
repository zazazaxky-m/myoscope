package com.myoscope.myoscope

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.util.Log
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * Replays a finished recording through the phone's built-in speaker (or a
 * wired headset). Ordinary media players follow Android's default routing,
 * which sends media to connected Bluetooth earbuds; this one asks for the
 * local output explicitly, like live playback does.
 */
class RecordingPlaybackBridge(context: Context, messenger: BinaryMessenger) :
    MethodChannel.MethodCallHandler {

    companion object {
        private const val TAG = "StethoscopeAudio"
    }

    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val channel = MethodChannel(messenger, "myoscope/recording_player")
    private var player: MediaPlayer? = null
    private var completed = false

    init {
        channel.setMethodCallHandler(this)
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        try {
            when (call.method) {
                "load" -> {
                    load(call.argument<String>("path") ?: error("path missing"))
                    result.success(state())
                }
                "play" -> {
                    val p = requirePlayer()
                    if (completed) {
                        p.seekTo(0)
                        completed = false
                    }
                    routeToLocalOutput(p)
                    p.start()
                    result.success(state())
                }
                "pause" -> {
                    player?.takeIf { it.isPlaying }?.pause()
                    result.success(state())
                }
                "seek" -> {
                    val p = requirePlayer()
                    p.seekTo(call.argument<Int>("ms") ?: 0)
                    completed = false
                    result.success(state())
                }
                "state" -> result.success(state())
                "unload" -> {
                    release()
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        } catch (e: Exception) {
            Log.w(TAG, "Replay ${call.method} failed: ${e.javaClass.simpleName}: ${e.message}")
            result.error("playback_failed", e.message ?: e.javaClass.simpleName, null)
        }
    }

    private fun load(path: String) {
        release()
        val p = MediaPlayer()
        try {
            p.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build(),
            )
            p.setDataSource(path)
            p.prepare()
        } catch (e: Exception) {
            p.release()
            throw e
        }
        p.setOnCompletionListener { completed = true }
        completed = false
        player = p
        Log.d(TAG, "Replay loaded: duration=${p.duration} ms")
    }

    private fun routeToLocalOutput(p: MediaPlayer) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return
        val outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        val target = outputs.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                it.type == AudioDeviceInfo.TYPE_USB_HEADSET
        } ?: outputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
        val ok = target?.let { p.setPreferredDevice(it) } ?: false
        Log.d(TAG, "Replay preferred output type=${target?.type} ok=$ok, mode=${audioManager.mode}")
    }

    private fun state(): Map<String, Any> {
        val p = player ?: return mapOf("position" to 0, "duration" to 0, "playing" to false, "completed" to false)
        return mapOf(
            "position" to p.currentPosition,
            "duration" to p.duration,
            "playing" to p.isPlaying,
            "completed" to completed,
        )
    }

    private fun requirePlayer() = player ?: error("No recording loaded")

    private fun release() {
        player?.let {
            try { if (it.isPlaying) it.stop() } catch (_: Exception) {}
            it.release()
        }
        player = null
        completed = false
    }

    fun dispose() {
        release()
        channel.setMethodCallHandler(null)
    }
}
