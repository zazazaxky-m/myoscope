import '../../models/analysis_result.dart';
import '../../models/audio_chunk.dart';

/// Asynchronous updates pushed by the backend for the open session.
sealed class BackendEvent {
  const BackendEvent();
}

final class AnalysisStarted extends BackendEvent {
  const AnalysisStarted();
}

final class AnalysisResultReceived extends BackendEvent {
  const AnalysisResultReceived(this.result);

  final AnalysisResult result;
}

final class AnalysisErrorReceived extends BackendEvent {
  const AnalysisErrorReceived(this.message);

  final String message;
}

enum BackendErrorKind { unavailable, timeout, rejected, invalidResponse }

class BackendException implements Exception {
  const BackendException(this.kind, this.message);

  final BackendErrorKind kind;
  final String message;

  @override
  String toString() => 'BackendException(${kind.name}): $message';
}

/// Client for the external analysis backend.
///
/// The transport (WebSocket, streaming HTTP, ...), endpoints, payloads,
/// authentication and response format are owned by the backend team and not
/// specified yet; see docs/INTEGRATION_SPECS.md. Implementations only move
/// data and map responses; they never analyse audio.
abstract interface class BackendApiService {
  /// Status updates and results for the current session.
  Stream<BackendEvent> get events;

  /// Opens a streaming session. Throws [BackendException] on failure.
  Future<void> openSession();

  /// Sends one chunk. Called strictly in sequence order, one at a time.
  /// Throws [BackendException] on failure.
  Future<void> sendChunk(AudioChunk chunk);

  /// Signals that all audio has been sent and analysis can complete.
  Future<void> finishSession();

  /// Abandons the session (interruption or failure). Must not throw.
  Future<void> cancelSession();

  Future<void> dispose();
}
