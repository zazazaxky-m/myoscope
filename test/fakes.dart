import 'dart:async';
import 'dart:typed_data';

import 'package:myoscope/models/bluetooth_connection_state.dart';
import 'package:myoscope/models/bluetooth_device_model.dart';
import 'package:myoscope/models/pcm_format.dart';
import 'package:myoscope/services/backend/backend_api_service.dart';
import 'package:myoscope/services/bluetooth/bluetooth_audio_service.dart';
import 'package:myoscope/services/inference/local_inference_service.dart';
import 'package:myoscope/services/playback/recording_player.dart';

const testDevice = BluetoothDeviceModel(
  id: 'AA:BB',
  name: 'Test stethoscope',
  isAudioConnected: true,
);

const pairedOnlyDevice = BluetoothDeviceModel(
  id: 'CC:DD',
  name: 'Paired only',
);

/// Hand-driven Bluetooth audio service.
class FakeBluetoothAudioService implements BluetoothAudioService {
  BluetoothAvailability availability = BluetoothAvailability.ready;
  bool grantPermissions = true;
  List<BluetoothDeviceModel> devices = const [testDevice, pairedOnlyDevice];
  BluetoothAudioException? connectError;
  BluetoothAudioException? startError;
  Object? muteError;
  final List<bool> muteCalls = [];
  int stopCalls = 0;

  final StreamController<void> _disconnects =
      StreamController<void>.broadcast();
  final StreamController<PlaybackStatus> _playback =
      StreamController<PlaybackStatus>.broadcast();
  StreamController<Uint8List>? _audio;

  bool get isStreaming => _audio != null;

  void emitPcm(Uint8List chunk) => _audio!.add(chunk);

  /// [seconds] of 16 kHz mono 16-bit audio in 100 ms chunks.
  void emitSeconds(double seconds, {int amplitude = 1000}) {
    final chunks = (seconds * 10).round();
    for (var c = 0; c < chunks; c++) {
      final s = Int16List(1600);
      for (var i = 0; i < s.length; i++) {
        s[i] = (i.isEven ? amplitude : -amplitude) + c;
      }
      emitPcm(s.buffer.asUint8List());
    }
  }

  void failAudio([String message = 'read error']) =>
      _audio!.addError(BluetoothAudioException(
          BluetoothAudioErrorKind.audioInputFailed, message));

  void dropLink() => _disconnects.add(null);

  void emitPlayback(PlaybackStatus status) => _playback.add(status);

  @override
  Future<BluetoothAvailability> checkAvailability() async => availability;

  @override
  Future<bool> requestPermissions() async {
    if (grantPermissions) availability = BluetoothAvailability.ready;
    return grantPermissions;
  }

  @override
  Future<List<BluetoothDeviceModel>> listDevices() async => devices;

  @override
  Future<void> connect(BluetoothDeviceModel device) async {
    if (connectError != null) throw connectError!;
  }

  @override
  Future<void> disconnect() => stopAudio();

  @override
  Stream<void> get unexpectedDisconnects => _disconnects.stream;

  @override
  Future<Stream<Uint8List>> startAudio(PcmFormat format) async {
    if (startError != null) throw startError!;
    // Closed in stopAudio().
    // ignore: close_sinks
    final c = StreamController<Uint8List>();
    _audio = c;
    return c.stream;
  }

  @override
  Future<void> stopAudio() async {
    stopCalls++;
    final c = _audio;
    _audio = null;
    await c?.close();
  }

  @override
  Future<void> setPlaybackMuted(bool muted) async {
    muteCalls.add(muted);
    if (muteError != null) throw muteError!;
  }

  @override
  Stream<PlaybackStatus> get playbackStatus => _playback.stream;

  @override
  Future<void> dispose() async {
    await _disconnects.close();
    await _playback.close();
  }
}

class FakeInferenceService implements LocalInferenceService {
  FakeInferenceService({this.output = 0.42});

  double output;
  LocalInferenceException? loadError;
  LocalInferenceException? predictError;
  Object? predictErrorObject;
  Float32List? lastFeatures;
  bool _loaded = false;

  @override
  Future<void> load() async {
    if (loadError != null) throw loadError!;
    _loaded = true;
  }

  @override
  bool get isLoaded => _loaded;

  @override
  int get inputLength => 532;

  @override
  Future<LocalPrediction> predict(Float32List features) async {
    lastFeatures = features;
    if (predictError != null) throw predictError!;
    if (predictErrorObject != null) throw predictErrorObject!;
    return LocalPrediction(
        rawOutput: output, computedAt: DateTime(2026), isMock: false);
  }

  @override
  Future<void> dispose() async {}
}

class FakeBackendApiService implements BackendApiService {
  BackendException? submitError;
  bool consent = true;
  final List<String> consentNames = [];
  final List<RecordingSubmission> submissions = [];
  final StreamController<BackendEvent> _events =
      StreamController<BackendEvent>.broadcast();

  void emit(BackendEvent event) => _events.add(event);

  @override
  Stream<BackendEvent> get events => _events.stream;

  @override
  Future<bool> hasConsent() async => consent;

  @override
  Future<void> giveConsent({String name = ''}) async {
    consentNames.add(name);
    consent = true;
  }

  @override
  Future<void> submitRecording(RecordingSubmission submission) async {
    submissions.add(submission);
    if (submitError != null) throw submitError!;
  }

  @override
  Future<void> cancel() async {}

  @override
  Future<void> dispose() => _events.close();
}

class FakeRecordingPlayer implements RecordingPlayer {
  final List<String> calls = [];
  final StreamController<PlayerSnapshot> _snapshots =
      StreamController<PlayerSnapshot>.broadcast();

  @override
  Stream<PlayerSnapshot> get snapshots => _snapshots.stream;

  @override
  Future<void> load(String path, Duration duration) async => calls.add('load');

  @override
  Future<void> play() async => calls.add('play');

  @override
  Future<void> pause() async => calls.add('pause');

  @override
  Future<void> seek(Duration position) async => calls.add('seek');

  @override
  Future<void> replay() async => calls.add('replay');

  @override
  Future<void> unload() async => calls.add('unload');

  @override
  Future<void> dispose() => _snapshots.close();
}
