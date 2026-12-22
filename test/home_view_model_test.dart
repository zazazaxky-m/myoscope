import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:myoscope/models/analysis_result.dart';
import 'package:myoscope/models/app_error.dart';
import 'package:myoscope/models/bluetooth_connection_state.dart';
import 'package:myoscope/models/session_status.dart';
import 'package:myoscope/presentation/home/home_view_model.dart';
import 'package:myoscope/services/audio/monitoring_session.dart';
import 'package:myoscope/services/backend/backend_api_service.dart';
import 'package:myoscope/services/bluetooth/bluetooth_audio_service.dart';
import 'package:myoscope/services/inference/local_analysis_service.dart';
import 'package:myoscope/services/inference/local_inference_service.dart';
import 'package:myoscope/services/recording/audio_recorder.dart';

import 'fakes.dart';

void main() {
  late FakeBluetoothAudioService bluetooth;
  late FakeInferenceService inference;
  late FakeBackendApiService backend;
  late FakeRecordingPlayer player;
  late InMemoryWavRecorder recorder;
  late HomeViewModel vm;

  setUp(() {
    bluetooth = FakeBluetoothAudioService();
    inference = FakeInferenceService();
    backend = FakeBackendApiService();
    player = FakeRecordingPlayer();
    recorder = InMemoryWavRecorder();
    vm = HomeViewModel(
      bluetooth: bluetooth,
      session: MonitoringSession(audio: bluetooth, recorder: recorder),
      localAnalysis: LocalAnalysisService(
        inference: inference,
        readWavBytes: (_) async => recorder.lastWav!,
      ),
      backend: backend,
      player: player,
    );
  });

  tearDown(() => vm.dispose());

  Future<void> connect() async {
    await vm.loadModel();
    expect(await vm.connectDevice(), isTrue);
    await vm.selectDevice(testDevice);
  }

  Future<void> flush() => Future<void>.delayed(Duration.zero);

  group('device', () {
    test('lists paired devices and connects to the active one', () async {
      expect(await vm.connectDevice(), isTrue);
      expect(vm.devices, [testDevice, pairedOnlyDevice]);
      await vm.selectDevice(testDevice);
      expect(vm.connectionState, BluetoothConnectionState.connected);
      expect(vm.monitorState, MonitorState.ready);
      expect(vm.primaryAction, PrimaryAction.startMonitoring);
    });

    test('a paired but not connected device is refused', () async {
      await vm.connectDevice();
      await vm.selectDevice(pairedOnlyDevice);
      expect(vm.connectionState, BluetoothConnectionState.connectionFailed);
      expect(vm.deviceError?.kind, AppErrorKind.deviceNotConnected);
    });

    test('Bluetooth off', () async {
      bluetooth.availability = BluetoothAvailability.disabled;
      expect(await vm.connectDevice(), isFalse);
      expect(vm.connectionState, BluetoothConnectionState.bluetoothDisabled);
      expect(vm.deviceError?.kind, AppErrorKind.bluetoothDisabled);
    });

    test('permission denied', () async {
      bluetooth
        ..availability = BluetoothAvailability.permissionRequired
        ..grantPermissions = false;
      expect(await vm.connectDevice(), isFalse);
      expect(vm.deviceError?.kind, AppErrorKind.permissionDenied);
    });

    test('permission granted on request continues', () async {
      bluetooth.availability = BluetoothAvailability.permissionRequired;
      expect(await vm.connectDevice(), isTrue);
    });

    test('no paired devices', () async {
      bluetooth.devices = const [];
      expect(await vm.connectDevice(), isFalse);
      expect(vm.deviceError?.kind, AppErrorKind.deviceNotFound);
    });

    test('connect failure', () async {
      bluetooth.connectError = const BluetoothAudioException(
          BluetoothAudioErrorKind.platform, 'boom');
      await vm.connectDevice();
      await vm.selectDevice(testDevice);
      expect(vm.connectionState, BluetoothConnectionState.connectionFailed);
      expect(vm.deviceError?.kind, AppErrorKind.connectionFailed);
      expect(vm.device, isNull);
    });
  });

  group('session', () {
    test('full flow: monitor, record, local AI, upload, backend result',
        () async {
      await connect();
      await vm.startMonitoring();
      expect(vm.monitorState, MonitorState.monitoring);
      expect(vm.recordingStatus, RecordingStatus.recording);

      bluetooth.emitSeconds(3.2);
      await flush();
      expect(vm.monitoredDuration, const Duration(milliseconds: 3200));

      await vm.stopMonitoring();
      expect(vm.monitorState, MonitorState.stopped);
      expect(vm.recordingStatus, RecordingStatus.saved);
      expect(vm.recording!.duration, const Duration(milliseconds: 3200));
      expect(player.calls, contains('load'));

      expect(vm.localStatus, LocalAnalysisStatus.completed);
      expect(vm.localPrediction!.rawOutput, 0.42);
      expect(inference.lastFeatures!.length, 532);

      expect(backend.submissions.single.localPrediction!.rawOutput, 0.42);
      expect(vm.backendStatus, BackendAnalysisStatus.processing);

      backend.emit(BackendResultReceived(AnalysisResult(
        fields: const {'k': 'v'},
        receivedAt: DateTime(2026),
        isMock: true,
      )));
      await flush();
      expect(vm.backendStatus, BackendAnalysisStatus.completed);
      expect(vm.backendResult!.fields, {'k': 'v'});
      // The backend result never overwrites the local one.
      expect(vm.localPrediction!.rawOutput, 0.42);
    });

    test('records the original PCM unchanged', () async {
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(0.2, amplitude: 1234);
      await flush();
      await vm.stopMonitoring();
      final wav = recorder.lastWav!;
      expect(wav.length, 44 + 2 * 1600 * 2);
      final first = wav.buffer.asByteData().getInt16(44, Endian.little);
      expect(first, 1234);
    });

    test('local AI failure does not block the upload', () async {
      inference.predictError = const LocalInferenceException(
          LocalInferenceErrorKind.preprocessing, 'bad features');
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await flush();
      await vm.stopMonitoring();

      expect(vm.recordingStatus, RecordingStatus.saved);
      expect(vm.localStatus, LocalAnalysisStatus.failed);
      expect(vm.localError?.kind, AppErrorKind.preprocessingFailed);
      expect(vm.localPrediction, isNull);
      expect(backend.submissions.single.localPrediction, isNull);
      expect(vm.backendStatus, BackendAnalysisStatus.processing);
    });

    test('an unexpected local error still lets the upload run', () async {
      inference.predictErrorObject = StateError('unexpected');
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await flush();
      await vm.stopMonitoring();
      expect(vm.localStatus, LocalAnalysisStatus.failed);
      expect(vm.localError?.kind, AppErrorKind.localInferenceFailed);
      expect(backend.submissions, hasLength(1));
    });

    test('model unavailable: recording and upload still work', () async {
      inference.loadError = const LocalInferenceException(
          LocalInferenceErrorKind.modelUnavailable, 'missing');
      await connect();
      expect(vm.modelStatus, ModelStatus.unavailable);
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await flush();
      await vm.stopMonitoring();
      expect(vm.recordingStatus, RecordingStatus.saved);
      expect(vm.localStatus, LocalAnalysisStatus.skipped);
      expect(backend.submissions, hasLength(1));
    });

    test('upload failure keeps the recording and local result', () async {
      backend.submitError = const BackendException(
          BackendErrorKind.networkUnavailable, 'offline');
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await flush();
      await vm.stopMonitoring();
      expect(vm.backendStatus, BackendAnalysisStatus.failed);
      expect(vm.backendError?.kind, AppErrorKind.networkUnavailable);
      expect(vm.recording, isNotNull);
      expect(vm.localStatus, LocalAnalysisStatus.completed);
    });

    test('backend analysis error is shown on the backend card only', () async {
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await flush();
      await vm.stopMonitoring();
      backend.emit(const BackendAnalysisError('bad audio'));
      await flush();
      expect(vm.backendError?.kind, AppErrorKind.backendAnalysisFailed);
      expect(vm.localError, isNull);
      expect(vm.localStatus, LocalAnalysisStatus.completed);
    });

    test('playback failure does not stop monitoring or recording', () async {
      await connect();
      await vm.startMonitoring();
      bluetooth.emitPlayback(PlaybackStatus.failed);
      bluetooth.emitSeconds(0.5);
      await flush();
      expect(vm.playbackError?.kind, AppErrorKind.playbackFailed);
      expect(vm.monitorState, MonitorState.monitoring);
      expect(vm.recordingStatus, RecordingStatus.recording);
    });

    test('mute affects playback only', () async {
      await connect();
      await vm.startMonitoring();
      await vm.toggleMute();
      bluetooth.emitSeconds(0.5);
      await flush();
      expect(vm.isMuted, isTrue);
      expect(bluetooth.muteCalls.last, isTrue);
      expect(vm.monitorState, MonitorState.monitoring);
      expect(vm.monitoredDuration, const Duration(milliseconds: 500));
    });

    test('capture error keeps what was recorded', () async {
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await flush();
      bluetooth.failAudio();
      await flush();
      await flush();
      expect(vm.monitorState, MonitorState.interrupted);
      expect(vm.monitoringError?.kind, AppErrorKind.streamInterrupted);
      expect(vm.recordingStatus, RecordingStatus.saved);
      expect(vm.recording!.duration, const Duration(milliseconds: 3200));
    });

    test('device disconnect while monitoring keeps the recording', () async {
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(1);
      await flush();
      bluetooth.dropLink();
      await flush();
      await flush();
      expect(vm.connectionState, BluetoothConnectionState.disconnected);
      expect(vm.deviceError?.kind, AppErrorKind.deviceDisconnected);
      expect(vm.monitorState, MonitorState.interrupted);
      expect(vm.recordingStatus, RecordingStatus.saved);
    });

    test('audio input that never opens', () async {
      bluetooth.startError = const BluetoothAudioException(
          BluetoothAudioErrorKind.audioInputUnavailable, 'SCO timeout');
      await connect();
      await vm.startMonitoring();
      expect(vm.monitorState, MonitorState.ready);
      expect(vm.monitoringError?.kind, AppErrorKind.audioInputUnavailable);
      expect(vm.recordingStatus, RecordingStatus.none);
    });

    test('stopping with no audio is a recording error, nothing uploaded',
        () async {
      await connect();
      await vm.startMonitoring();
      await vm.stopMonitoring();
      expect(vm.recordingStatus, RecordingStatus.failed);
      expect(vm.recordingError?.kind, AppErrorKind.recordingFailed);
      expect(vm.backendStatus, BackendAnalysisStatus.skipped);
      expect(backend.submissions, isEmpty);
    });

    test('a new session clears the previous results', () async {
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await flush();
      await vm.stopMonitoring();
      await vm.startMonitoring();
      expect(vm.recording, isNull);
      expect(vm.localPrediction, isNull);
      expect(vm.backendResult, isNull);
      expect(vm.localStatus, LocalAnalysisStatus.waiting);
    });

    Future<void> record(double seconds) async {
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(seconds);
      await flush();
      await vm.stopMonitoring();
    }

    test('sent to the server whether or not the phone indicates MI', () async {
      for (final output in [0.1, 0.9]) {
        inference.output = output;
        backend.submissions.clear();
        if (!vm.isConnected) await connect();
        await vm.startMonitoring();
        bluetooth.emitSeconds(3.2);
        await flush();
        await vm.stopMonitoring();
        expect(vm.localPrediction!.indicatesMi, output > 0.5);
        expect(backend.submissions, hasLength(1));
        backend.emit(const BackendStillPending());
        await flush();
      }
    });

    test('nothing is sent without consent; it can be sent afterwards',
        () async {
      backend.consent = false;
      await record(3.2);
      expect(backend.submissions, isEmpty);
      expect(vm.backendStatus, BackendAnalysisStatus.skipped);
      expect(vm.localStatus, LocalAnalysisStatus.completed);
      expect(vm.canRetryUpload, isTrue);

      await vm.giveUploadConsent(name: 'Test');
      await vm.retryUpload();
      expect(backend.consentNames, ['Test']);
      expect(backend.submissions, hasLength(1));
      expect(vm.canRetryUpload, isFalse);
    });

    test('under 3 s is not sent, and not retryable', () async {
      await record(2.9);
      expect(backend.submissions, isEmpty);
      expect(vm.backendError?.kind, AppErrorKind.recordingTooShort);
      expect(vm.canRetryUpload, isFalse);
    });

    test('over 2 minutes is not sent', () async {
      await record(120.1);
      expect(backend.submissions, isEmpty);
      expect(vm.backendError?.kind, AppErrorKind.recordingTooLong);
    });

    test('a failed upload can be retried', () async {
      backend.submitError = const BackendException(
          BackendErrorKind.networkUnavailable, 'offline');
      await record(3.2);
      expect(vm.backendError?.kind, AppErrorKind.networkUnavailable);
      backend.submitError = null;
      await vm.retryUpload();
      expect(vm.backendError, isNull);
      expect(vm.backendStatus, BackendAnalysisStatus.processing);
      expect(backend.submissions, hasLength(2));
    });

    test('late backend events after a new session are ignored', () async {
      await connect();
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await flush();
      await vm.stopMonitoring();
      await vm.startMonitoring();
      backend.emit(BackendResultReceived(AnalysisResult(
          fields: const {'old': 'x'},
          receivedAt: DateTime(2026),
          isMock: true)));
      await flush();
      expect(vm.backendResult, isNull);
    });
  });
}
