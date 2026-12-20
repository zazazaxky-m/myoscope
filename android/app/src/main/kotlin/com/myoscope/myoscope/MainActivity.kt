package com.myoscope.myoscope

import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine

class MainActivity : FlutterActivity() {
    private var audioBridge: StethoscopeAudioBridge? = null
    private var replayBridge: RecordingPlaybackBridge? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        audioBridge = StethoscopeAudioBridge(applicationContext, messenger)
        replayBridge = RecordingPlaybackBridge(applicationContext, messenger)
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        replayBridge?.dispose()
        replayBridge = null
        audioBridge?.dispose()
        audioBridge = null
        super.cleanUpFlutterEngine(flutterEngine)
    }
}
