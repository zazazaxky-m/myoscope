import 'package:flutter/foundation.dart';

/// Output of the on-device model for one recording.
///
/// A first indication only, never a diagnosis: a doctor has to verify it.
@immutable
class LocalPrediction {
  const LocalPrediction({
    required this.rawOutput,
    required this.computedAt,
    required this.isMock,
  });

  /// As in the legacy app: above 0.5 is "MI". Not calibrated on patient data
  /// as far as we know.
  static const double miThreshold = 0.5;

  /// Model output, a sigmoid value in [0, 1]. Null when no model was run.
  final double? rawOutput;

  /// Whether the model indicates myocardial infarction (MI).
  bool? get indicatesMi {
    final p = rawOutput;
    return p == null ? null : p > miThreshold;
  }

  final DateTime computedAt;

  /// True when produced by the mock service (no model was run).
  final bool isMock;
}

enum LocalInferenceErrorKind {
  modelUnavailable,
  invalidModel,
  invalidRecording,
  preprocessing,
  inference,
}

class LocalInferenceException implements Exception {
  const LocalInferenceException(this.kind, this.message);

  final LocalInferenceErrorKind kind;
  final String message;

  @override
  String toString() => 'LocalInferenceException(${kind.name}): $message';
}

/// Runs the on-device model on prepared features.
abstract interface class LocalInferenceService {
  /// Loads the model and validates its tensors. Throws
  /// [LocalInferenceException] ([LocalInferenceErrorKind.modelUnavailable]
  /// or [LocalInferenceErrorKind.invalidModel]).
  Future<void> load();

  bool get isLoaded;

  /// Number of input features the model expects.
  int get inputLength;

  Future<LocalPrediction> predict(Float32List features);

  Future<void> dispose();
}

/// MOCK ONLY: no model is run.
class MockLocalInferenceService implements LocalInferenceService {
  bool _loaded = false;

  @override
  Future<void> load() async => _loaded = true;

  @override
  bool get isLoaded => _loaded;

  @override
  int get inputLength => 532;

  @override
  Future<LocalPrediction> predict(Float32List features) async {
    await Future<void>.delayed(const Duration(milliseconds: 400));
    return LocalPrediction(
      rawOutput: null,
      computedAt: DateTime.now(),
      isMock: true,
    );
  }

  @override
  Future<void> dispose() async {}
}
