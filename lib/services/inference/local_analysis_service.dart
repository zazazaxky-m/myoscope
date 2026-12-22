import 'dart:io';

import 'package:flutter/foundation.dart';

import '../../models/pcm_format.dart';
import '../../models/recording_info.dart';
import '../recording/wav.dart';
import 'legacy_filter.dart';
import 'legacy_mfcc.dart';
import 'local_inference_service.dart';

/// Recording -> legacy filter -> legacy MFCC features -> on-device model.
///
/// Prediction runs after the recording is complete, as in the legacy app.
/// Preprocessing and inference run off the UI isolate.
class LocalAnalysisService {
  LocalAnalysisService({
    required this.inference,
    this.stdMode = StdMode.population,
    this.legacyFilter = true,
    this.readWavBytes,
  });

  final LocalInferenceService inference;
  final StdMode stdMode;

  /// Filters a copy of the audio as the legacy app did. The recording itself
  /// and the upload stay unfiltered.
  final bool legacyFilter;

  /// Overrides how the WAV is read (used for in-memory mock recordings).
  final Future<Uint8List> Function(RecordingInfo recording)? readWavBytes;

  Future<LocalPrediction> analyze(RecordingInfo recording) async {
    if (!inference.isLoaded) await inference.load();

    final Uint8List bytes;
    try {
      bytes = readWavBytes != null
          ? await readWavBytes!(recording)
          : await File(recording.path).readAsBytes();
    } on FileSystemException catch (e) {
      throw LocalInferenceException(
        LocalInferenceErrorKind.invalidRecording,
        'Recording could not be read: ${e.message}',
      );
    }

    final Float32List features;
    try {
      // Background isolate on mobile; same thread on web.
      features = await compute(_featuresTask, (bytes, stdMode, legacyFilter));
    } on PreprocessingException catch (e) {
      throw LocalInferenceException(
          LocalInferenceErrorKind.preprocessing, e.message);
    } on WavFormatException catch (e) {
      throw LocalInferenceException(
          LocalInferenceErrorKind.invalidRecording, e.message);
    }
    return inference.predict(features);
  }
}

Float32List _featuresTask((Uint8List, StdMode, bool) args) =>
    featuresFromWav(args.$1, args.$2, legacyFilter: args.$3);

/// Validates the WAV is in the format the legacy preprocessing expects and
/// extracts the model features.
Float32List featuresFromWav(
  Uint8List wavBytes,
  StdMode mode, {
  required bool legacyFilter,
}) {
  final info = parseWav(wavBytes);
  if (info.format != PcmFormat.legacyDefault) {
    throw PreprocessingException(
      'The model preprocessing expects ${PcmFormat.legacyDefault}, '
      'the recording is ${info.format}.',
    );
  }
  final samples = readPcm16(wavBytes, info);
  return extractLegacyFeatures(
    legacyFilter ? applyLegacyFilter(samples) : samples,
    stdMode: mode,
  );
}
