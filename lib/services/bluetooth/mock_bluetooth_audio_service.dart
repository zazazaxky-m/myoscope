import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';

import '../../models/bluetooth_connection_state.dart';
import '../../models/bluetooth_device_model.dart';
import '../../models/pcm_format.dart';
import 'bluetooth_audio_service.dart';

/// MOCK ONLY. Simulates the stethoscope without hardware. The audio is
/// low-level random noise, not a heart sound, and nothing is played aloud.
class MockBluetoothAudioService implements BluetoothAudioService {
  MockBluetoothAudioService(
      {this.chunkInterval = const Duration(milliseconds: 20)});

  static const BluetoothDeviceModel mockDevice = BluetoothDeviceModel(
    id: 'mock-stethoscope',
    name: 'Mock stethoscope',
    isAudioConnected: true,
    isMock: true,
  );

  final Duration chunkInterval;
  final StreamController<void> _disconnects =
      StreamController<void>.broadcast();
  final StreamController<PlaybackStatus> _playback =
      StreamController<PlaybackStatus>.broadcast();
  final math.Random _random = math.Random(1);
  StreamController<Uint8List>? _audio;
  Timer? _timer;
  bool _connected = false;
  bool _muted = false;

  @override
  Future<BluetoothAvailability> checkAvailability() async =>
      BluetoothAvailability.ready;

  @override
  Future<bool> requestPermissions() async => true;

  @override
  Future<List<BluetoothDeviceModel>> listDevices() async {
    await Future<void>.delayed(const Duration(milliseconds: 400));
    return const [mockDevice];
  }

  @override
  Future<void> connect(BluetoothDeviceModel device) async {
    await Future<void>.delayed(const Duration(milliseconds: 600));
    _connected = true;
  }

  @override
  Future<void> disconnect() async {
    await stopAudio();
    _connected = false;
  }

  @override
  Stream<void> get unexpectedDisconnects => _disconnects.stream;

  @override
  Future<Stream<Uint8List>> startAudio(PcmFormat format) async {
    if (!_connected) {
      throw const BluetoothAudioException(
        BluetoothAudioErrorKind.deviceNotConnected,
        'Device is not connected',
      );
    }
    await stopAudio();
    await Future<void>.delayed(const Duration(milliseconds: 500));
    // Rounded to whole frames so the chunk is always whole samples.
    final frames = format.sampleRate * chunkInterval.inMilliseconds ~/ 1000;
    // Closed in stopAudio().
    // ignore: close_sinks
    final controller = StreamController<Uint8List>();
    _audio = controller;
    _timer = Timer.periodic(chunkInterval, (_) {
      final samples = Int16List(frames * format.channels);
      for (var i = 0; i < samples.length; i++) {
        samples[i] = _random.nextInt(400) - 200;
      }
      controller.add(samples.buffer.asUint8List());
    });
    _playback.add(_muted ? PlaybackStatus.muted : PlaybackStatus.playing);
    return controller.stream;
  }

  @override
  Future<void> stopAudio() async {
    _timer?.cancel();
    _timer = null;
    final controller = _audio;
    _audio = null;
    if (controller != null) {
      _playback.add(PlaybackStatus.inactive);
      await controller.close();
    }
  }

  @override
  Future<void> setPlaybackMuted(bool muted) async {
    _muted = muted;
    if (_audio != null) {
      _playback.add(muted ? PlaybackStatus.muted : PlaybackStatus.playing);
    }
  }

  @override
  Stream<PlaybackStatus> get playbackStatus => _playback.stream;

  @override
  Future<void> dispose() async {
    await stopAudio();
    await _disconnects.close();
    await _playback.close();
  }
}
