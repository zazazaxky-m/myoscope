import 'dart:typed_data';

import '../../models/bluetooth_connection_state.dart';
import '../../models/bluetooth_device_model.dart';

const Duration kDefaultScanTimeout = Duration(seconds: 6);

/// Transport-agnostic access to the heart sound device.
///
/// The hardware protocol is not specified yet (BLE vs Classic, UUIDs,
/// streaming commands, packet format). A production implementation must be
/// written against the hardware team's specification; see
/// docs/INTEGRATION_SPECS.md. This interface does not know about the backend.
abstract interface class BluetoothService {
  /// Reports whether Bluetooth is on and permissions are granted.
  Future<BluetoothAvailability> checkAvailability();

  /// Asks the OS for the Bluetooth permissions. Returns true when granted.
  Future<bool> requestPermission();

  /// Scans for the heart sound device. The stream completes after [timeout].
  /// Cancelling the subscription stops the scan.
  Stream<BluetoothDeviceModel> scan({Duration timeout = kDefaultScanTimeout});

  /// Connects to [device]. Throws [BluetoothException] on failure. Completes
  /// only after the link is usable (services discovered, where applicable).
  Future<void> connect(BluetoothDeviceModel device);

  /// Disconnects on request. Must not emit on [unexpectedDisconnects].
  Future<void> disconnect();

  /// Emits when the link drops without [disconnect] being called.
  Stream<void> get unexpectedDisconnects;

  /// Starts streaming and returns the raw packets in arrival order.
  /// The stream emits an error if the stream breaks, and completes when the
  /// device ends it. Throws [BluetoothException] if streaming cannot start.
  Stream<Uint8List> startStreaming();

  /// Asks the device to stop streaming. The packet stream then completes.
  Future<void> stopStreaming();

  Future<void> dispose();
}

class BluetoothException implements Exception {
  const BluetoothException(this.message);

  final String message;

  @override
  String toString() => 'BluetoothException: $message';
}
