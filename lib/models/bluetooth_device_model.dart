import 'package:flutter/foundation.dart';

@immutable
class BluetoothDeviceModel {
  const BluetoothDeviceModel({
    required this.id,
    required this.name,
    this.isAudioConnected = false,
    this.isMock = false,
  });

  /// Platform identifier: MAC address on Android, audio port UID on iOS.
  final String id;
  final String name;

  /// True when the phone's Bluetooth headset (HFP) link to the device is up.
  /// Only such a device can be used as the audio input.
  final bool isAudioConnected;

  /// True for the simulated device used in mock mode.
  final bool isMock;

  @override
  bool operator ==(Object other) =>
      other is BluetoothDeviceModel && other.id == id;

  @override
  int get hashCode => id.hashCode;
}
