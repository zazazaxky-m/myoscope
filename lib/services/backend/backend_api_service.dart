import 'package:flutter/foundation.dart';

import '../../models/analysis_result.dart';
import '../../models/recording_info.dart';
import '../inference/local_inference_service.dart';

/// What the app hands to the backend after a session. The server currently
/// accepts only the WAV; it has no field for [localPrediction].
@immutable
class RecordingSubmission {
  const RecordingSubmission({
    required this.recording,
    required this.localPrediction,
    this.deviceName,
  });

  /// The validated WAV.
  final RecordingInfo recording;

  /// Kept separate from the server result; null if local analysis failed.
  final LocalPrediction? localPrediction;
  final String? deviceName;
}

/// Updates for the submitted recording.
sealed class BackendEvent {
  const BackendEvent();
}

/// The server accepted the recording and is analysing it.
final class BackendProcessing extends BackendEvent {
  const BackendProcessing();
}

final class BackendResultReceived extends BackendEvent {
  const BackendResultReceived(this.result);

  final AnalysisResult result;
}

final class BackendAnalysisError extends BackendEvent {
  const BackendAnalysisError(this.message);

  final String message;
}

/// The recording is stored, but the server's analysis is taking very long.
final class BackendStillPending extends BackendEvent {
  const BackendStillPending();
}

enum BackendErrorKind {
  networkUnavailable,
  serverUnavailable,
  rejected,
  timeout,
  invalidResponse,
  consentRequired,
}

class BackendException implements Exception {
  const BackendException(this.kind, this.message);

  final BackendErrorKind kind;
  final String message;

  @override
  String toString() => 'BackendException(${kind.name}): $message';
}

/// Client for the server-side AI analysis.
///
/// Implementations upload and map responses; they never analyse audio.
abstract interface class BackendApiService {
  Stream<BackendEvent> get events;

  /// Whether the user agreed to health data being processed by the server.
  /// Nothing may be sent before that.
  Future<bool> hasConsent();

  /// Records the user's agreement. [name] is what doctors see; optional.
  Future<void> giveConsent({String name = ''});

  /// Uploads the recording. Completes when the upload is accepted; the
  /// analysis then arrives on [events]. Calling it again with the same
  /// recording retries without storing it twice. Throws [BackendException].
  Future<void> submitRecording(RecordingSubmission submission);

  /// Stops waiting for the current submission. Must not throw.
  Future<void> cancel();

  Future<void> dispose();
}
