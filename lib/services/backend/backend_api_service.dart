import 'package:flutter/foundation.dart';

import '../../models/analysis_result.dart';
import '../../models/recording_info.dart';
import '../inference/local_inference_service.dart';

/// What the app hands to the backend after a session. Which of these
/// fields are sent, and under which names, is up to the backend contract.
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

enum BackendErrorKind { networkUnavailable, rejected, timeout, invalidResponse }

class BackendException implements Exception {
  const BackendException(this.kind, this.message);

  final BackendErrorKind kind;
  final String message;

  @override
  String toString() => 'BackendException(${kind.name}): $message';
}

/// Client for the server-side AI analysis.
///
/// The endpoint, authentication, upload fields, response format and
/// whether results are synchronous, polled or pushed are owned by the
/// backend team and NOT specified yet (docs/INTEGRATION_SPECS.md). Only a
/// mock exists. Implementations upload and map responses; they never
/// analyse audio.
abstract interface class BackendApiService {
  Stream<BackendEvent> get events;

  /// Uploads the recording. Completes when the upload is accepted; the
  /// analysis then arrives on [events]. Throws [BackendException].
  Future<void> submitRecording(RecordingSubmission submission);

  /// Stops waiting for the current submission. Must not throw.
  Future<void> cancel();

  Future<void> dispose();
}
