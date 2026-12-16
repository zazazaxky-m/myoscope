import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:myoscope/models/analysis_status.dart';
import 'package:myoscope/models/app_error.dart';
import 'package:myoscope/models/audio_stream_state.dart';
import 'package:myoscope/models/bluetooth_connection_state.dart';
import 'package:myoscope/presentation/home/home_view_model.dart';
import 'package:myoscope/services/audio/audio_stream_service.dart';
import 'package:myoscope/services/audio/mock_packet_codec.dart';
import 'package:myoscope/services/backend/backend_api_service.dart';

import 'fakes.dart';

void main() {
  late FakeBluetoothService bluetooth;
  late FakeBackendApiService backend;
  late AudioStreamService pipeline;
  late HomeViewModel vm;

  setUp(() {
    bluetooth = FakeBluetoothService();
    backend = FakeBackendApiService();
    pipeline = AudioStreamService(
      bluetooth: bluetooth,
      backend: backend,
      decoder: MockPacketCodec(),
    );
    vm = HomeViewModel(
      bluetooth: bluetooth,
      backend: backend,
      pipeline: pipeline,
      isMockMode: false,
    );
  });

  tearDown(() async {
    vm.dispose();
    await pipeline.dispose();
  });

  Future<void> connect() async {
    await vm.connectDevice();
    await settle();
    await vm.selectDevice(testDevice);
  }

  test('starts disconnected with connect as the primary action', () {
    expect(vm.connectionState, BluetoothConnectionState.disconnected);
    expect(vm.streamState, AudioStreamState.idle);
    expect(vm.analysisStatus, AnalysisStatus.notConnected);
    expect(vm.primaryAction, PrimaryAction.connect);
  });

  test('reports Bluetooth disabled', () async {
    bluetooth.availability = BluetoothAvailability.disabled;
    await vm.connectDevice();

    expect(vm.connectionState, BluetoothConnectionState.bluetoothDisabled);
    expect(vm.error?.kind, AppErrorKind.bluetoothDisabled);
  });

  test('reports permission denied', () async {
    bluetooth
      ..availability = BluetoothAvailability.permissionRequired
      ..grantPermission = false;
    await vm.connectDevice();

    expect(vm.connectionState, BluetoothConnectionState.permissionRequired);
    expect(vm.error?.kind, AppErrorKind.permissionDenied);
  });

  test('scans after permission is granted', () async {
    bluetooth.availability = BluetoothAvailability.permissionRequired;
    await vm.connectDevice();

    expect(vm.connectionState, BluetoothConnectionState.scanning);
    await settle();
    expect(vm.discoveredDevices, [testDevice]);
  });

  test('reports device not found when the scan finds nothing', () async {
    bluetooth.devicesToFind = [];
    await vm.connectDevice();
    await settle();

    expect(vm.connectionState, BluetoothConnectionState.disconnected);
    expect(vm.error?.kind, AppErrorKind.deviceNotFound);
  });

  test('reports a failed connection', () async {
    bluetooth.connectError = Exception('refused');
    await connect();

    expect(vm.connectionState, BluetoothConnectionState.connectionFailed);
    expect(vm.device, isNull);
    expect(vm.error?.kind, AppErrorKind.connectionFailed);
  });

  test('connects and becomes ready to stream', () async {
    await connect();

    expect(vm.connectionState, BluetoothConnectionState.connected);
    expect(vm.device, testDevice);
    expect(vm.streamState, AudioStreamState.ready);
    expect(vm.primaryAction, PrimaryAction.startStreaming);
  });

  test('full session: stream, stop, then show the backend result', () async {
    await connect();
    await vm.startStreaming();
    expect(vm.streamState, AudioStreamState.streaming);
    expect(vm.analysisStatus, AnalysisStatus.sendingData);
    expect(vm.primaryAction, PrimaryAction.stopStreaming);

    bluetooth.emitPacket(MockPacketCodec.encode(0, Uint8List(8)));
    await settle();
    await settle();

    await vm.stopStreaming();
    expect(vm.streamState, AudioStreamState.stopped);
    expect(vm.analysisStatus, AnalysisStatus.waitingForAnalysis);
    expect(vm.primaryAction, PrimaryAction.analysisInProgress);
    expect(backend.sentSequences, [0]);

    backend.eventsController.add(const AnalysisStarted());
    await settle();
    expect(vm.analysisStatus, AnalysisStatus.analyzing);

    backend.emitResult({'Status': 'ok'});
    await settle();
    expect(vm.analysisStatus, AnalysisStatus.analysisCompleted);
    expect(vm.result?.fields, {'Status': 'ok'});
    expect(vm.primaryAction, PrimaryAction.startStreaming);
  });

  test('ignores a repeated result after completion', () async {
    await connect();
    await vm.startStreaming();
    await vm.stopStreaming();
    backend.emitResult({'Status': 'first'});
    await settle();
    backend.emitResult({'Status': 'second'});
    await settle();

    expect(vm.result?.fields, {'Status': 'first'});
  });

  test('backend error marks the analysis as failed', () async {
    await connect();
    await vm.startStreaming();
    await vm.stopStreaming();
    backend.eventsController.add(const AnalysisErrorReceived('bad audio'));
    await settle();

    expect(vm.analysisStatus, AnalysisStatus.analysisFailed);
    expect(vm.failedDuring, AnalysisStatus.waitingForAnalysis);
    expect(vm.error?.kind, AppErrorKind.analysisFailed);
  });

  test('backend unavailable at start keeps the session closed', () async {
    backend.openError =
        const BackendException(BackendErrorKind.unavailable, 'offline');
    await connect();
    await vm.startStreaming();

    expect(vm.streamState, AudioStreamState.ready);
    expect(vm.analysisStatus, AnalysisStatus.notConnected);
    expect(vm.error?.kind, AppErrorKind.backendUnavailable);
  });

  test('unexpected disconnect while streaming interrupts the session',
      () async {
    await connect();
    await vm.startStreaming();

    bluetooth.disconnects.add(null);
    await settle();

    expect(vm.connectionState, BluetoothConnectionState.disconnected);
    expect(vm.streamState, AudioStreamState.interrupted);
    expect(vm.analysisStatus, AnalysisStatus.analysisFailed);
    expect(vm.error?.kind, AppErrorKind.streamInterrupted);
    expect(backend.cancelled, isTrue);
    expect(vm.primaryAction, PrimaryAction.connect);
  });

  test('unexpected disconnect while idle reports the disconnection', () async {
    await connect();
    bluetooth.disconnects.add(null);
    await settle();

    expect(vm.streamState, AudioStreamState.idle);
    expect(vm.error?.kind, AppErrorKind.deviceDisconnected);
  });

  test('disconnect while streaming stops gracefully first', () async {
    await connect();
    await vm.startStreaming();
    await vm.disconnectDevice();

    expect(backend.finished, isTrue);
    expect(vm.connectionState, BluetoothConnectionState.disconnected);
    expect(vm.streamState, AudioStreamState.idle);
  });

  test('does not start a second session while one is in progress', () async {
    await connect();
    await vm.startStreaming();
    await vm.startStreaming();

    expect(bluetooth.startStreamingCalls, 1);
  });
}
