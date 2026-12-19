import 'dart:typed_data';

import '../../models/bluetooth_connection_state.dart';
import '../../models/bluetooth_device_model.dart';
import '../../models/pcm_format.dart';

enum BluetoothAudioErrorKind {
  /// The selected device is paired but its headset (HFP) link is not up.
  deviceNotConnected,

  /// The Bluetooth audio channel (SCO / HFP input) did not open in time.
  audioInputUnavailable,

  /// The platform failed to start capturing audio.
  audioInputFailed,

  /// Anything else reported by the platform.
  platform,
}

class BluetoothAudioException implements Exception {
  const BluetoothAudioException(this.kind, this.message);

  final BluetoothAudioErrorKind kind;
  final String message;

  @override
  String toString() => 'BluetoothAudioException(${kind.name}): $message';
}

/// The stethoscope, used the same way as the legacy MyoScope Android app:
/// a Bluetooth headset (HFP) whose microphone is opened over SCO.
///
/// There is no BLE, UUID or packet protocol: the OS delivers PCM audio.
/// Live playback runs inside the native layer, next to capture, so it never
/// waits for Dart, recording, inference or the network.
abstract interface class BluetoothAudioService {
  Future<BluetoothAvailability> checkAvailability();

  /// Requests Bluetooth and microphone permissions. True when all granted.
  Future<bool> requestPermissions();

  /// Paired devices (Android) or currently available Bluetooth HFP inputs
  /// (iOS, which cannot list paired devices).
  Future<List<BluetoothDeviceModel>> listDevices();

  /// Makes [device] the active headset. Throws [BluetoothAudioException].
  Future<void> connect(BluetoothDeviceModel device);

  /// Stops audio and releases the Bluetooth audio channel.
  Future<void> disconnect();

  /// Emits when the headset link drops without [disconnect].
  Stream<void> get unexpectedDisconnects;

  /// Opens the Bluetooth audio input and starts live playback. Resolves once
  /// audio is flowing. The stream carries the ORIGINAL captured PCM
  /// (signed 16-bit little-endian), unmodified by playback processing.
  /// It errors if capture breaks.
  Future<Stream<Uint8List>> startAudio(PcmFormat format);

  /// Stops capture and live playback.
  Future<void> stopAudio();

  /// Mutes live playback only. Capture and recording are not affected.
  Future<void> setPlaybackMuted(bool muted);

  Stream<PlaybackStatus> get playbackStatus;

  Future<void> dispose();
}
