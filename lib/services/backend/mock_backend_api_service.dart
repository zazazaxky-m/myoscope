import 'dart:async';

import '../../models/analysis_result.dart';
import '../../models/audio_chunk.dart';
import 'backend_api_service.dart';

/// MOCK ONLY. Accepts audio and replies with a simulated, clearly labelled
/// response. It performs no analysis and returns no medical information.
class MockBackendApiService implements BackendApiService {
  MockBackendApiService({
    this.analysisStartDelay = const Duration(milliseconds: 600),
    this.analysisDuration = const Duration(seconds: 2),
  });

  final Duration analysisStartDelay;
  final Duration analysisDuration;

  final StreamController<BackendEvent> _events =
      StreamController<BackendEvent>.broadcast();
  final List<Timer> _timers = [];
  bool _sessionOpen = false;
  int _chunksReceived = 0;

  @override
  Stream<BackendEvent> get events => _events.stream;

  @override
  Future<void> openSession() async {
    await Future<void>.delayed(const Duration(milliseconds: 300));
    _cancelTimers();
    _sessionOpen = true;
    _chunksReceived = 0;
  }

  @override
  Future<void> sendChunk(AudioChunk chunk) async {
    if (!_sessionOpen) {
      throw const BackendException(
        BackendErrorKind.rejected,
        'No open session',
      );
    }
    await Future<void>.delayed(const Duration(milliseconds: 5));
    _chunksReceived++;
  }

  @override
  Future<void> finishSession() async {
    if (!_sessionOpen) {
      throw const BackendException(
        BackendErrorKind.rejected,
        'No open session',
      );
    }
    await Future<void>.delayed(const Duration(milliseconds: 200));
    _sessionOpen = false;
    final chunks = _chunksReceived;
    _timers
      ..add(Timer(analysisStartDelay, () => _emit(const AnalysisStarted())))
      ..add(Timer(analysisStartDelay + analysisDuration, () {
        _emit(
          AnalysisResultReceived(
            AnalysisResult(
              fields: {
                'Response': 'Simulated completion',
                'Chunks received': '$chunks',
                'Note': 'Mock backend. No AI analysis was performed.',
              },
              receivedAt: DateTime.now(),
              isMock: true,
            ),
          ),
        );
      }));
  }

  @override
  Future<void> cancelSession() async {
    _sessionOpen = false;
    _cancelTimers();
  }

  void _emit(BackendEvent event) {
    if (!_events.isClosed) _events.add(event);
  }

  void _cancelTimers() {
    for (final timer in _timers) {
      timer.cancel();
    }
    _timers.clear();
  }

  @override
  Future<void> dispose() async {
    _cancelTimers();
    await _events.close();
  }
}
