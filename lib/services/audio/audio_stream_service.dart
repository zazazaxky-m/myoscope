import 'dart:async';
import 'dart:collection';
import 'dart:typed_data';

import '../../models/app_error.dart';
import '../../models/audio_chunk.dart';
import '../../models/pipeline_stats.dart';
import '../backend/backend_api_service.dart';
import '../bluetooth/bluetooth_service.dart';
import 'audio_packet_decoder.dart';

sealed class PipelineEvent {
  const PipelineEvent();
}

final class PipelineStatsUpdated extends PipelineEvent {
  const PipelineStatsUpdated(this.stats);

  final PipelineStats stats;
}

/// The session ended on its own because of a device or transmission error.
final class PipelineFailed extends PipelineEvent {
  const PipelineFailed(this.error);

  final AppError error;
}

/// Real-time relay: device packets -> decoder -> bounded queue -> backend.
///
/// - Chunks are forwarded while streaming, one at a time, in sequence order.
/// - Memory is bounded by [maxQueuedChunks]. If the backend falls that far
///   behind, the session is stopped and reported rather than silently
///   dropping audio. (Pending backend spec: the real policy may differ.)
/// - Sequence gaps and duplicates are counted; duplicates are dropped.
/// - Audio is never stored beyond the in-flight queue and never logged.
class AudioStreamService {
  AudioStreamService({
    required BluetoothService bluetooth,
    required BackendApiService backend,
    required AudioPacketDecoder decoder,
    this.maxQueuedChunks = 64,
    this.requestTimeout = const Duration(seconds: 10),
  })  : _bluetooth = bluetooth,
        _backend = backend,
        _decoder = decoder;

  final BluetoothService _bluetooth;
  final BackendApiService _backend;
  final AudioPacketDecoder _decoder;
  final int maxQueuedChunks;
  final Duration requestTimeout;

  final StreamController<PipelineEvent> _events =
      StreamController<PipelineEvent>.broadcast();
  final Queue<AudioChunk> _queue = Queue<AudioChunk>();
  StreamSubscription<Uint8List>? _packetSub;
  Completer<void>? _idle;
  bool _active = false;
  bool _stopping = false;
  bool _sending = false;
  int? _expectedSequence;
  PipelineStats _stats = const PipelineStats();

  Stream<PipelineEvent> get events => _events.stream;
  PipelineStats get stats => _stats;
  bool get isActive => _active;

  /// Opens the backend session, then starts the device stream.
  /// Throws [AppError] if either step fails.
  Future<void> start() async {
    if (_active) throw StateError('Streaming session already active');
    _queue.clear();
    _decoder.reset();
    _expectedSequence = null;
    _stopping = false;
    _stats = const PipelineStats();

    try {
      await _withTimeout(_backend.openSession());
    } on Object catch (e) {
      throw _errorFor(e);
    }

    final Stream<Uint8List> packets;
    try {
      packets = _bluetooth.startStreaming();
    } on Object catch (e) {
      await _quietly(_backend.cancelSession());
      throw _errorFor(e);
    }

    _active = true;
    _packetSub = packets.listen(
      _onPacket,
      onError: _onPacketError,
      onDone: _onPacketsDone,
    );
  }

  /// Stops the device stream, sends what is still queued, and finishes the
  /// backend session. Returns false if the session failed on the way (a
  /// [PipelineFailed] event has then been emitted).
  Future<bool> stop() async {
    if (!_active) return false;
    _stopping = true;
    await _quietly(_bluetooth.stopStreaming());
    await _packetSub?.cancel();
    _packetSub = null;

    await _drain();
    if (!_active) return false;

    try {
      await _withTimeout(_backend.finishSession());
    } on Object catch (e) {
      _fail(_errorFor(e));
      return false;
    }
    _active = false;
    return true;
  }

  /// Abandons the session without emitting [PipelineFailed], e.g. when the
  /// caller already knows the device disconnected.
  Future<void> abort() async {
    if (!_active) return;
    _active = false;
    _queue.clear();
    _completeIdle();
    final sub = _packetSub;
    _packetSub = null;
    await sub?.cancel();
    await _quietly(_backend.cancelSession());
  }

  void _onPacket(Uint8List packet) {
    if (!_active) return;

    final List<AudioChunk> chunks;
    try {
      chunks = _decoder.decode(packet);
    } on FormatException {
      _stats = _stats.copyWith(invalidPackets: _stats.invalidPackets + 1);
      _emitStats();
      return;
    }

    _stats = _stats.copyWith(
      packetsReceived: _stats.packetsReceived + 1,
      bytesReceived: _stats.bytesReceived + packet.length,
      lastPacketAt: DateTime.now(),
    );

    for (final chunk in chunks) {
      if (!_acceptSequence(chunk)) continue;
      if (_queue.length >= maxQueuedChunks) {
        _fail(const AppError(
          AppErrorKind.transmissionFailed,
          detail: 'Send buffer full: the backend is not keeping up.',
        ));
        return;
      }
      _queue.add(chunk);
    }

    _emitStats();
    unawaited(_pump());
  }

  bool _acceptSequence(AudioChunk chunk) {
    final expected = _expectedSequence;
    if (expected != null && chunk.sequence < expected) {
      _stats = _stats.copyWith(duplicateChunks: _stats.duplicateChunks + 1);
      return false;
    }
    if (expected != null && chunk.sequence > expected) {
      _stats = _stats.copyWith(
        missingChunks: _stats.missingChunks + (chunk.sequence - expected),
      );
    }
    _expectedSequence = chunk.sequence + 1;
    return true;
  }

  /// Sends queued chunks strictly one at a time, in order.
  Future<void> _pump() async {
    if (_sending) return;
    _sending = true;
    try {
      while (_active && _queue.isNotEmpty) {
        final chunk = _queue.first;
        await _withTimeout(_backend.sendChunk(chunk));
        if (!_active) break;
        _queue.removeFirst();
        _stats = _stats.copyWith(
          chunksSent: _stats.chunksSent + 1,
          bytesSent: _stats.bytesSent + chunk.payload.length,
        );
        _emitStats();
      }
    } on Object catch (e) {
      _fail(_errorFor(e));
    } finally {
      _sending = false;
      _completeIdle();
    }
  }

  Future<void> _drain() async {
    while (_active && (_sending || _queue.isNotEmpty)) {
      final idle = _idle ??= Completer<void>();
      if (!_sending) unawaited(_pump());
      await idle.future;
    }
  }

  void _onPacketError(Object error) {
    if (_stopping) return;
    _fail(const AppError(
      AppErrorKind.streamInterrupted,
      detail: 'The device stream reported an error.',
    ));
  }

  void _onPacketsDone() {
    if (_stopping) return;
    _fail(const AppError(
      AppErrorKind.streamInterrupted,
      detail: 'The device ended the stream.',
    ));
  }

  void _fail(AppError error) {
    if (!_active) return;
    _active = false;
    _queue.clear();
    _completeIdle();
    final sub = _packetSub;
    _packetSub = null;
    unawaited(sub?.cancel());
    unawaited(_quietly(_bluetooth.stopStreaming()));
    unawaited(_quietly(_backend.cancelSession()));
    if (!_events.isClosed) _events.add(PipelineFailed(error));
  }

  void _emitStats() {
    if (!_events.isClosed) _events.add(PipelineStatsUpdated(_stats));
  }

  void _completeIdle() {
    final idle = _idle;
    _idle = null;
    if (idle != null && !idle.isCompleted) idle.complete();
  }

  Future<T> _withTimeout<T>(Future<T> future) => future.timeout(
        requestTimeout,
        onTimeout: () => throw const BackendException(
          BackendErrorKind.timeout,
          'The analysis service did not respond in time.',
        ),
      );

  static AppError _errorFor(Object error) {
    if (error is AppError) return error;
    if (error is BluetoothException) {
      return AppError(AppErrorKind.streamInterrupted, detail: error.message);
    }
    if (error is BackendException) {
      return switch (error.kind) {
        BackendErrorKind.unavailable => AppError(
            AppErrorKind.backendUnavailable,
            detail: error.message,
          ),
        BackendErrorKind.timeout ||
        BackendErrorKind.rejected ||
        BackendErrorKind.invalidResponse =>
          AppError(AppErrorKind.transmissionFailed, detail: error.message),
      };
    }
    return const AppError(AppErrorKind.transmissionFailed);
  }

  static Future<void> _quietly(Future<void> future) async {
    try {
      await future;
    } on Object {
      // Best-effort cleanup; the failure that triggered it is already reported.
    }
  }

  Future<void> dispose() async {
    await abort();
    await _events.close();
  }
}
