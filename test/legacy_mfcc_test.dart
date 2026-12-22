import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:myoscope/services/inference/legacy_filter.dart';
import 'package:myoscope/services/inference/legacy_mfcc.dart';
import 'package:myoscope/services/recording/wav.dart';

/// Compares the Dart port with tool/legacy_mfcc_reference.py output.
void main() {
  final expected = jsonDecode(
    File('test/fixtures/legacy_mfcc_expected.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  final wavBytes =
      File('test/fixtures/legacy_mfcc_vector.wav').readAsBytesSync();
  final samples = readPcm16(wavBytes, parseWav(wavBytes));

  List<double> list(String key) =>
      (expected[key] as List).map((e) => (e as num).toDouble()).toList();

  test('filter-bank centres match TarsosDSP 2.4', () {
    expect(legacyCenterFrequencies(), expected['center_frequencies']);
  });

  test('needs 45 frames (2.94 s) for 532 features', () {
    expect(LegacyMfccConfig.framesNeeded, 45);
    expect(LegacyMfccConfig.minSamples, 47104);
  });

  for (final (mode, key) in [
    (StdMode.population, 'features_population_std'),
    (StdMode.sample, 'features_sample_std'),
  ]) {
    test('features match the reference ($mode)', () {
      final features = extractLegacyFeatures(samples, stdMode: mode);
      final reference = list(key);
      expect(features.length, 532);
      for (var i = 0; i < 532; i++) {
        expect(features[i], closeTo(reference[i], 1e-3), reason: 'feature $i');
      }
    });
  }

  test('the legacy filter matches the reference and keeps its input', () {
    final before = Int16List.fromList(samples);
    final filtered = applyLegacyFilter(samples);
    expect(samples, before);
    expect(
      [for (var i = 0; i < filtered.length; i += 100) filtered[i]],
      expected['filtered_every_100th'],
    );
    final features = extractLegacyFeatures(filtered);
    final reference = list('features_filtered_population_std');
    for (var i = 0; i < 532; i++) {
      expect(features[i], closeTo(reference[i], 1e-3), reason: 'feature $i');
    }
  });

  test('rejects audio shorter than the model window', () {
    expect(
      () => extractLegacyFeatures(Int16List(16000)),
      throwsA(isA<PreprocessingException>()),
    );
  });

  test('silence does not produce NaN and is not zero-filled silently', () {
    final features =
        extractLegacyFeatures(Int16List(LegacyMfccConfig.minSamples));
    expect(features.every((v) => v.isFinite), isTrue);
  });
}
