import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:myoscope/models/pcm_format.dart';
import 'package:myoscope/services/bluetooth/bluetooth_audio_service.dart';
import 'package:myoscope/services/bluetooth/platform_bluetooth_audio_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  const methods = MethodChannel('myoscope/bluetooth_audio');
  const pcm = MethodChannel('myoscope/bluetooth_audio/pcm');
  const events = MethodChannel('myoscope/bluetooth_audio/events');

  setUp(() {
    // EventChannels talk to the platform through listen/cancel method calls.
    messenger.setMockMethodCallHandler(pcm, (_) async => null);
    messenger.setMockMethodCallHandler(events, (_) async => null);
  });

  tearDown(() {
    messenger.setMockMethodCallHandler(methods, null);
    messenger.setMockMethodCallHandler(pcm, null);
    messenger.setMockMethodCallHandler(events, null);
  });

  test('a failed native start throws instead of hanging', () async {
    messenger.setMockMethodCallHandler(methods, (call) async {
      if (call.method == 'startAudio') {
        throw PlatformException(
            code: 'audio_input_unavailable', message: 'SCO disconnected');
      }
      return null;
    });
    final service = PlatformBluetoothAudioService();

    await expectLater(
      service
          .startAudio(PcmFormat.legacyDefault)
          .timeout(const Duration(seconds: 2)),
      throwsA(isA<BluetoothAudioException>().having((e) => e.kind, 'kind',
          BluetoothAudioErrorKind.audioInputUnavailable)),
    );
    await service.dispose();
  });

  test('a successful start returns the PCM stream', () async {
    messenger.setMockMethodCallHandler(methods, (_) async => null);
    final service = PlatformBluetoothAudioService();
    final stream = await service
        .startAudio(PcmFormat.legacyDefault)
        .timeout(const Duration(seconds: 2));
    expect(stream, isA<Stream<Uint8List>>());
    await service.stopAudio().timeout(const Duration(seconds: 2));
    await service.dispose();
  });
}
