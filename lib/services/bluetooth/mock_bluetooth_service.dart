import 'dart:async';
import 'dart:typed_data';

import '../../models/bluetooth_connection_state.dart';
import '../../models/bluetooth_device_model.dart';
import '../audio/mock_packet_codec.dart';
import 'bluetooth_service.dart';

/// MOCK ONLY. Simulates a device so the app can be developed without
/// hardware. Packets carry silence (zero bytes), not heart sounds, and use
/// the invented [MockPacketCodec] format, not the real device protocol.
class MockBluetoothService implements BluetoothService {
  MockBluetoothService({
    this.packetInterval = const Duration(milliseconds: 50),
    this.payloadLength = 160,
  });

  static const BluetoothDeviceModel mockDevice = BluetoothDeviceModel(
    id: 'mock-device-01',
    name: 'Mock stethoscope',
    isMock: true,
  );

  final Duration packetInterval;
  final int payloadLength;

  final StreamController<void> _disconnects =
      StreamController<void>.broadcast();
  StreamController<Uint8List>? _packets;
  Timer? _timer;
  bool _connected = false;
  int _sequence = 0;

  @override
  Future<BluetoothAvailability> checkAvailability() async =>
      BluetoothAvailability.ready;

  @override
  Future<bool> requestPermission() async => true;

  @override
  Stream<BluetoothDeviceModel> scan({
    Duration timeout = kDefaultScanTimeout,
  }) async* {
    const discoveryDelay = Duration(milliseconds: 800);
    await Future<void>.delayed(discoveryDelay);
    yield mockDevice;
    if (timeout > discoveryDelay) {
      await Future<void>.delayed(timeout - discoveryDelay);
    }
  }

  @override
  Future<void> connect(BluetoothDeviceModel device) async {
    await Future<void>.delayed(const Duration(seconds: 1));
    if (device != mockDevice) {
      throw const BluetoothException('Unknown mock device');
    }
    _connected = true;
  }

  @override
  Future<void> disconnect() async {
    await stopStreaming();
    _connected = false;
  }

  @override
  Stream<void> get unexpectedDisconnects => _disconnects.stream;

  @override
  Stream<Uint8List> startStreaming() {
    if (!_connected) {
      throw const BluetoothException('Device is not connected');
    }
    _stopTimer();
    _sequence = 0;
    // Closed in stopStreaming() / simulateUnexpectedDisconnect().
    // ignore: close_sinks
    final controller = StreamController<Uint8List>(onCancel: _stopTimer);
    _packets = controller;
    _timer = Timer.periodic(packetInterval, (_) {
      controller.add(
        MockPacketCodec.encode(_sequence++, Uint8List(payloadLength)),
      );
    });
    return controller.stream;
  }

  @override
  Future<void> stopStreaming() async {
    _stopTimer();
    final controller = _packets;
    _packets = null;
    await controller?.close();
  }

  /// Development helper: simulates the device dropping the link.
  void simulateUnexpectedDisconnect() {
    _connected = false;
    _stopTimer();
    final controller = _packets;
    _packets = null;
    if (controller != null) {
      controller.addError(const BluetoothException('Device disconnected'));
      unawaited(controller.close());
    }
    _disconnects.add(null);
  }

  void _stopTimer() {
    _timer?.cancel();
    _timer = null;
  }

  @override
  Future<void> dispose() async {
    await stopStreaming();
    await _disconnects.close();
  }
}
