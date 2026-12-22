import 'dart:async';

import '../../models/analysis_result.dart';
import 'backend_api_service.dart';

/// MOCK ONLY. Pretends to upload and replies with a clearly labelled
/// simulated response. No audio leaves the phone and no analysis is done.
class MockBackendApiService implements BackendApiService {
  MockBackendApiService({
    this.uploadDuration = const Duration(milliseconds: 900),
    this.analysisDuration = const Duration(seconds: 2),
  });

  final Duration uploadDuration;
  final Duration analysisDuration;

  final StreamController<BackendEvent> _events =
      StreamController<BackendEvent>.broadcast();
  final List<Timer> _timers = [];

  @override
  Stream<BackendEvent> get events => _events.stream;

  @override
  Future<bool> hasConsent() async => true; // nothing leaves the phone

  @override
  Future<void> giveConsent({String name = ''}) async {}

  @override
  Future<void> submitRecording(RecordingSubmission submission) async {
    _cancelTimers();
    await Future<void>.delayed(uploadDuration);
    final seconds = submission.recording.duration.inMilliseconds / 1000;
    _timers
      ..add(Timer(Duration.zero, () => _emit(const BackendProcessing())))
      ..add(Timer(analysisDuration, () {
        _emit(BackendResultReceived(AnalysisResult(
          fields: {
            'Response': 'Simulated completion',
            'Audio received': '${seconds.toStringAsFixed(1)} s',
            'Note': 'Mock server. No audio was uploaded and no AI analysis '
                'was performed.',
          },
          receivedAt: DateTime.now(),
          isMock: true,
        )));
      }));
  }

  @override
  Future<void> cancel() async => _cancelTimers();

  void _emit(BackendEvent event) {
    if (!_events.isClosed) _events.add(event);
  }

  void _cancelTimers() {
    for (final t in _timers) {
      t.cancel();
    }
    _timers.clear();
  }

  @override
  Future<void> dispose() async {
    _cancelTimers();
    await _events.close();
  }
}
