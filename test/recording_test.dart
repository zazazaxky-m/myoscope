import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:myoscope/models/pcm_format.dart';
import 'package:myoscope/services/recording/audio_recorder.dart';
import 'package:myoscope/services/recording/wav.dart';

void main() {
  late Directory dir;

  setUp(
      () async => dir = await Directory.systemTemp.createTemp('myoscope_rec'));
  tearDown(() => dir.delete(recursive: true));

  Uint8List pcm(List<int> samples) =>
      Int16List.fromList(samples).buffer.asUint8List();

  test('header round-trips through the parser', () {
    final header = buildWavHeader(PcmFormat.legacyDefault, 3200);
    final bytes = Uint8List(44 + 3200)..setAll(0, header);
    final info = parseWav(bytes);
    expect(info.format, PcmFormat.legacyDefault);
    expect(info.dataLength, 3200);
    expect(info.duration, const Duration(milliseconds: 100));
  });

  test('rejects truncated and non-PCM files', () {
    expect(() => parseWav(Uint8List(20)), throwsA(isA<WavFormatException>()));
    final header = buildWavHeader(PcmFormat.legacyDefault, 3200);
    expect(() => parseWav(Uint8List.fromList(header)),
        throwsA(isA<WavFormatException>()));
  });

  test('writes chunks incrementally into a valid WAV, unchanged', () async {
    final file = File('${dir.path}/r.wav');
    final recorder = WavFileRecorder(newFile: () async => file);
    await recorder.start(PcmFormat.legacyDefault);
    for (var i = 0; i < 50; i++) {
      recorder.add(pcm(List.generate(160, (j) => i * 100 + j - 3000)));
    }
    final info = await recorder.stop();

    expect(info.dataBytes, 50 * 320);
    expect(info.duration, const Duration(milliseconds: 500));
    final bytes = await file.readAsBytes();
    final samples = readPcm16(bytes, parseWav(bytes));
    expect(samples.length, 50 * 160);
    expect(samples.first, -3000);
    expect(samples[160], 100 - 3000);
  });

  test('an empty recording is invalid and is deleted', () async {
    final file = File('${dir.path}/empty.wav');
    final recorder = WavFileRecorder(newFile: () async => file);
    await recorder.start(PcmFormat.legacyDefault);
    await expectLater(recorder.stop(), throwsA(isA<RecordingException>()));
    expect(file.existsSync(), isFalse);
  });

  test('a chunk that is not whole frames fails the recording', () async {
    final recorder =
        WavFileRecorder(newFile: () async => File('${dir.path}/odd.wav'));
    await recorder.start(PcmFormat.legacyDefault);
    recorder.add(Uint8List(3));
    expect(recorder.failure, isNotNull);
    await recorder.abort();
  });

  test('the write buffer is bounded', () async {
    final recorder = WavFileRecorder(
      newFile: () async => File('${dir.path}/big.wav'),
      maxPendingBytes: 1000,
    );
    await recorder.start(PcmFormat.legacyDefault);
    for (var i = 0; i < 10; i++) {
      recorder.add(Uint8List(400));
    }
    expect(recorder.failure, isNotNull);
    await recorder.abort();
  });

  test('abort removes the file', () async {
    final file = File('${dir.path}/a.wav');
    final recorder = WavFileRecorder(newFile: () async => file);
    await recorder.start(PcmFormat.legacyDefault);
    recorder.add(pcm(List.filled(160, 1)));
    await recorder.abort();
    expect(file.existsSync(), isFalse);
  });
}
