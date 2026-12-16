import 'dart:async';
import 'dart:typed_data';

import 'package:myoscope/models/analysis_result.dart';
import 'package:myoscope/models/audio_chunk.dart';
import 'package:myoscope/models/bluetooth_connection_state.dart';
import 'package:myoscope/models/bluetooth_device_model.dart';
import 'package:myoscope/services/backend/backend_api_service.dart';
import 'package:myoscope/services/bluetooth/bluetooth_service.dart';

const testDevice = BluetoothDeviceModel(id: 'dev-1', name: 'Test device');

class FakeBluetoothService implements BluetoothService {
  BluetoothAvailability availability = BluetoothAvailability.ready;
  BluetoothAvailability availabilityAfterPermission =
      BluetoothAvailability.ready;
  bool grantPermission = true;
  List<BluetoothDeviceModel> devicesToFind = [testDevice];
  Object? connectError;
  int startStreamingCalls = 0;
  int stopStreamingCalls = 0;

  // Closed in dispose().
  // ignore: close_sinks
  final StreamController<void> disconnects = StreamController<void>.broadcast();
  // Closed in stopStreaming().
  // ignore: close_sinks
  StreamController<Uint8List>? packets;
  bool _permissionRequested = false;

  @override
  Future<BluetoothAvailability> checkAvailability() async =>
      _permissionRequested ? availabilityAfterPermission : availability;

  @override
  Future<bool> requestPermission() async {
    _permissionRequested = true;
    return grantPermission;
  }

  @override
  Stream<BluetoothDeviceModel> scan({Duration timeout = kDefaultScanTimeout}) =>
      Stream.fromIterable(devicesToFind);

  @override
  Future<void> connect(BluetoothDeviceModel device) async {
    final error = connectError;
    if (error != null) throw error;
  }

  @override
  Future<void> disconnect() async {}

  @override
  Stream<void> get unexpectedDisconnects => disconnects.stream;

  @override
  Stream<Uint8List> startStreaming() {
    startStreamingCalls++;
    packets = StreamController<Uint8List>();
    return packets!.stream;
  }

  @override
  Future<void> stopStreaming() async {
    stopStreamingCalls++;
    final controller = packets;
    packets = null;
    await controller?.close();
  }

  void emitPacket(Uint8List packet) => packets!.add(packet);

  @override
  Future<void> dispose() async {
    await disconnects.close();
  }
}

class FakeBackendApiService implements BackendApiService {
  final StreamController<BackendEvent> eventsController =
      StreamController<BackendEvent>.broadcast();
  final List<int> sentSequences = [];
  Object? openError;
  Object? sendError;

  /// When set, sendChunk waits on it, to simulate a slow backend.
  Completer<void>? sendGate;
  bool sessionOpen = false;
  bool finished = false;
  bool cancelled = false;

  @override
  Stream<BackendEvent> get events => eventsController.stream;

  @override
  Future<void> openSession() async {
    final error = openError;
    if (error != null) throw error;
    sessionOpen = true;
  }

  @override
  Future<void> sendChunk(AudioChunk chunk) async {
    final gate = sendGate;
    if (gate != null) await gate.future;
    final error = sendError;
    if (error != null) throw error;
    sentSequences.add(chunk.sequence);
  }

  @override
  Future<void> finishSession() async {
    finished = true;
    sessionOpen = false;
  }

  @override
  Future<void> cancelSession() async {
    cancelled = true;
    sessionOpen = false;
  }

  void emitResult(Map<String, String> fields) {
    eventsController.add(AnalysisResultReceived(
      AnalysisResult(fields: fields, receivedAt: DateTime(2026), isMock: false),
    ));
  }

  @override
  Future<void> dispose() async {
    await eventsController.close();
  }
}

/// Lets pending microtasks and zero-delay timers run.
Future<void> settle() => Future<void>.delayed(Duration.zero);
