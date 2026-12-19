import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../models/app_error.dart';
import '../../models/pcm_format.dart';
import '../../models/recording_info.dart';
import '../bluetooth/bluetooth_audio_service.dart';
import '../recording/audio_recorder.dart';

@immutable
class SessionStats {
  const SessionStats({
    this.bytesReceived = 0,
    this.chunks = 0,
    this.peakLevel = 0,
    this.lastChunkAt,
  });

  final int bytesReceived;
  final int chunks;

  /// Peak of the most recent chunk, 0..1 of full scale (original audio).
  final double peakLevel;
  final DateTime? lastChunkAt;
}

sealed class SessionEvent {
  const SessionEvent();
}

final class SessionStatsUpdated extends SessionEvent {
  const SessionStatsUpdated(this.stats);

  final SessionStats stats;
}

/// Capture broke; the recording made so far is kept if it can be finalised.
final class SessionInterrupted extends SessionEvent {
  const SessionInterrupted(this.error);

  final AppError error;
}

/// Writing the recording failed. Live monitoring continues.
final class SessionRecordingFailed extends SessionEvent {
  const SessionRecordingFailed(this.error);

  final AppError error;
}

/// One monitoring session: Bluetooth audio in, fanned out to
///  - live playback (inside the native layer, never blocked by Dart),
///  - the recorder (original PCM, written incrementally to a WAV),
///  - level metrics for the UI.
class MonitoringSession {
  MonitoringSession({required this.audio, required this.recorder});

  final BluetoothAudioService audio;
  final AudioRecorder recorder;

  final StreamController<SessionEvent> _events =
      StreamController<SessionEvent>.broadcast();
  // Cancelled in finish() and abort().
  // ignore: cancel_subscriptions
  StreamSubscription<Uint8List>? _sub;
  PcmFormat? _format;
  bool _active = false;
  bool _recordingFailed = false;
  SessionStats _stats = const SessionStats();

  Stream<SessionEvent> get events => _events.stream;
  SessionStats get stats => _stats;
  bool get isActive => _active;
  PcmFormat? get format => _format;

  /// Throws [AppError] if the recording or the audio input cannot start.
  Future<void> start(PcmFormat format) async {
    if (_active) throw StateError('Session already active');
    _stats = const SessionStats();
    _recordingFailed = false;
    _format = format;
    try {
      await recorder.start(format);
    } on RecordingException catch (e) {
      throw AppError(AppErrorKind.recordingFailed, detail: e.message);
    }
    final Stream<Uint8List> pcm;
    try {
      pcm = await audio.startAudio(format);
    } on BluetoothAudioException catch (e) {
      await recorder.abort();
      throw AppError(
        e.kind == BluetoothAudioErrorKind.deviceNotConnected
            ? AppErrorKind.deviceDisconnected
            : AppErrorKind.audioInputUnavailable,
        detail: e.message,
      );
    }
    _active = true;
    _sub = pcm.listen(_onPcm, onError: _onError, onDone: _onDone);
  }

  void _onPcm(Uint8List chunk) {
    if (!_active) return;
    recorder.add(chunk);
    final failure = recorder.failure;
    if (failure != null && !_recordingFailed) {
      _recordingFailed = true;
      _events.add(SessionRecordingFailed(
        AppError(AppErrorKind.recordingFailed, detail: failure.message),
      ));
    }
    _stats = SessionStats(
      bytesReceived: _stats.bytesReceived + chunk.length,
      chunks: _stats.chunks + 1,
      peakLevel: _peak(chunk),
      lastChunkAt: DateTime.now(),
    );
    _events.add(SessionStatsUpdated(_stats));
  }

  void _onError(Object error) {
    if (!_active) return;
    _active = false;
    _events.add(SessionInterrupted(AppError(
      AppErrorKind.streamInterrupted,
      detail: error is BluetoothAudioException ? error.message : '$error',
    )));
  }

  void _onDone() {
    if (!_active) return;
    _active = false;
    _events.add(const SessionInterrupted(AppError(
      AppErrorKind.streamInterrupted,
      detail: 'The audio input closed unexpectedly.',
    )));
  }

  /// Stops audio and finalises the WAV. Also used after an interruption to
  /// keep what was recorded. Throws [AppError] (recording failed / invalid).
  Future<RecordingInfo> finish() async {
    _active = false;
    final sub = _sub;
    _sub = null;
    try {
      await audio.stopAudio();
    } on Object {
      // The audio path is going away either way.
    }
    await sub?.cancel();
    try {
      return await recorder.stop();
    } on RecordingException catch (e) {
      throw AppError(AppErrorKind.recordingFailed, detail: e.message);
    } on StateError {
      throw const AppError(AppErrorKind.recordingFailed,
          detail: 'No recording');
    }
  }

  /// Stops audio and discards the recording.
  Future<void> abort() async {
    _active = false;
    final sub = _sub;
    _sub = null;
    await sub?.cancel();
    try {
      await audio.stopAudio();
    } on Object {
      // Ignore: tearing down.
    }
    await recorder.abort();
  }

  static double _peak(Uint8List chunk) {
    final data = ByteData.sublistView(chunk);
    var peak = 0;
    for (var i = 0; i + 1 < chunk.length; i += 2) {
      final v = data.getInt16(i, Endian.little).abs();
      if (v > peak) peak = v;
    }
    return peak / 32768;
  }

  Future<void> dispose() async {
    await abort();
    await _events.close();
  }
}
