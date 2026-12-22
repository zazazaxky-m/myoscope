import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:myoscope/models/pcm_format.dart';
import 'package:myoscope/models/recording_info.dart';
import 'package:myoscope/services/inference/legacy_mfcc.dart';
import 'package:myoscope/services/inference/litert_inference_service.dart';
import 'package:myoscope/services/inference/local_analysis_service.dart';
import 'package:myoscope/services/inference/local_inference_service.dart';

/// Runs the real assets/models/model.tflite with LiteRT on the host.
void main() {
  final expected = jsonDecode(
    File('test/fixtures/legacy_mfcc_expected.json').readAsStringSync(),
  ) as Map<String, dynamic>;

  late LiteRtInferenceService service;

  setUp(() {
    service = LiteRtInferenceService(
      loadModelBytes: () => File('assets/models/model.tflite').readAsBytes(),
    );
  });

  tearDown(() => service.dispose());

  test('loads the model and validates its tensors', () async {
    await service.load();
    expect(service.isLoaded, isTrue);
    expect(service.inputLength, 532);
  });

  test('reports a missing model as unavailable', () async {
    final missing = LiteRtInferenceService(
      loadModelBytes: () => File('assets/models/missing.tflite').readAsBytes(),
    );
    await expectLater(
      missing.load(),
      throwsA(isA<LocalInferenceException>().having(
          (e) => e.kind, 'kind', LocalInferenceErrorKind.modelUnavailable)),
    );
  });

  test('rejects a file that is not a model', () async {
    final bad = LiteRtInferenceService(
      loadModelBytes: () async => Uint8List.fromList(List.filled(64, 7)),
    );
    await expectLater(
      bad.load(),
      throwsA(isA<LocalInferenceException>()
          .having((e) => e.kind, 'kind', LocalInferenceErrorKind.invalidModel)),
    );
  });

  test('rejects features of the wrong length', () async {
    await service.load();
    await expectLater(
      service.predict(Float32List(10)),
      throwsA(isA<LocalInferenceException>()),
    );
  });

  test('filters a copy of the audio like the legacy app by default', () async {
    final prediction =
        await LocalAnalysisService(inference: service).analyze(RecordingInfo(
      path: 'test/fixtures/legacy_mfcc_vector.wav',
      format: PcmFormat.legacyDefault,
      dataBytes: 0,
      recordedAt: DateTime(2026),
    ));
    expect(
      prediction.rawOutput,
      closeTo(
          expected['model_output_filtered_population_std'] as double, 1e-3),
    );
  });

  test('unfiltered end to end matches the Python reference', () async {
    final analysis =
        LocalAnalysisService(inference: service, legacyFilter: false);
    final prediction = await analysis.analyze(RecordingInfo(
      path: 'test/fixtures/legacy_mfcc_vector.wav',
      format: PcmFormat.legacyDefault,
      dataBytes: 0,
      recordedAt: DateTime(2026),
    ));

    expect(prediction.isMock, isFalse);
    expect(
      prediction.rawOutput,
      closeTo(expected['model_output_population_std'] as double, 1e-3),
    );
  });

  test('sample-std variant matches the reference too', () async {
    final analysis =
        LocalAnalysisService(
            inference: service, stdMode: StdMode.sample, legacyFilter: false);
    final prediction = await analysis.analyze(RecordingInfo(
      path: 'test/fixtures/legacy_mfcc_vector.wav',
      format: PcmFormat.legacyDefault,
      dataBytes: 0,
      recordedAt: DateTime(2026),
    ));
    expect(
      prediction.rawOutput,
      closeTo(expected['model_output_sample_std'] as double, 1e-3),
    );
  });

  test('a too-short recording is a preprocessing error, not zeros', () async {
    final dir = await Directory.systemTemp.createTemp('myoscope_test');
    addTearDown(() => dir.delete(recursive: true));
    final wav = File('${dir.path}/short.wav');
    final bytes =
        File('test/fixtures/legacy_mfcc_vector.wav').readAsBytesSync();
    // Keep the header and 1 s of audio, patch the sizes.
    final short = Uint8List.fromList(bytes.sublist(0, 44 + 32000));
    ByteData.sublistView(short)
      ..setUint32(4, 36 + 32000, Endian.little)
      ..setUint32(40, 32000, Endian.little);
    await wav.writeAsBytes(short);

    await expectLater(
      LocalAnalysisService(inference: service).analyze(RecordingInfo(
        path: wav.path,
        format: PcmFormat.legacyDefault,
        dataBytes: 32000,
        recordedAt: DateTime(2026),
      )),
      throwsA(isA<LocalInferenceException>().having(
          (e) => e.kind, 'kind', LocalInferenceErrorKind.preprocessing)),
    );
  });
}
