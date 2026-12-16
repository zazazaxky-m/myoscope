import 'package:flutter/foundation.dart';

@immutable
class BluetoothDeviceModel {
  const BluetoothDeviceModel({
    required this.id,
    required this.name,
    this.rssi,
    this.isMock = false,
  });

  /// Platform identifier (MAC address on Android, UUID on iOS).
  final String id;
  final String name;

  /// Signal strength in dBm, when the platform reports it.
  final int? rssi;

  /// True for the simulated device used in mock mode.
  final bool isMock;

  @override
  bool operator ==(Object other) =>
      other is BluetoothDeviceModel && other.id == id;

  @override
  int get hashCode => id.hashCode;
}
