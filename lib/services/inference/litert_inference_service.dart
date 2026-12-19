import 'dart:typed_data';

import 'package:flutter_litert/flutter_litert.dart';

import 'local_inference_service.dart';

/// Runs model.tflite with LiteRT, on a background isolate.
///
/// Expects input [1, 532] float32 and output [1, 1] float32 (verified with
/// LiteRT on 2026-12-20); [load] fails if the model differs.
class LiteRtInferenceService implements LocalInferenceService {
  LiteRtInferenceService({required this.loadModelBytes});

  /// Reads the model, e.g. from the asset bundle.
  final Future<Uint8List> Function() loadModelBytes;

  static const List<int> expectedInputShape = [1, 532];
  static const List<int> expectedOutputShape = [1, 1];

  Interpreter? _interpreter;
  IsolateInterpreter? _isolate;

  @override
  bool get isLoaded => _isolate != null;

  @override
  int get inputLength => expectedInputShape[1];

  @override
  Future<void> load() async {
    if (isLoaded) return;
    final Uint8List bytes;
    try {
      bytes = await loadModelBytes();
    } on Object catch (e) {
      throw LocalInferenceException(
        LocalInferenceErrorKind.modelUnavailable,
        'model.tflite could not be read: $e',
      );
    }

    final Interpreter interpreter;
    try {
      interpreter = Interpreter.fromBuffer(bytes);
      interpreter.allocateTensors();
    } on Object catch (e) {
      throw LocalInferenceException(
        LocalInferenceErrorKind.invalidModel,
        'LiteRT could not load the model: $e',
      );
    }

    final input = interpreter.getInputTensors();
    final output = interpreter.getOutputTensors();
    final valid = input.length == 1 &&
        output.length == 1 &&
        listEquals(input.single.shape, expectedInputShape) &&
        listEquals(output.single.shape, expectedOutputShape) &&
        input.single.type == TensorType.float32 &&
        output.single.type == TensorType.float32;
    if (!valid) {
      interpreter.close();
      throw LocalInferenceException(
        LocalInferenceErrorKind.invalidModel,
        'Unexpected tensors: input ${input.map((t) => '${t.shape} ${t.type.name}')}, '
        'output ${output.map((t) => '${t.shape} ${t.type.name}')}',
      );
    }

    _interpreter = interpreter;
    _isolate = await IsolateInterpreter.create(address: interpreter.address);
  }

  @override
  Future<LocalPrediction> predict(Float32List features) async {
    final isolate = _isolate;
    if (isolate == null) {
      throw const LocalInferenceException(
        LocalInferenceErrorKind.modelUnavailable,
        'Model not loaded',
      );
    }
    if (features.length != inputLength) {
      throw LocalInferenceException(
        LocalInferenceErrorKind.preprocessing,
        'Expected $inputLength features, got ${features.length}',
      );
    }
    if (features.any((v) => !v.isFinite)) {
      throw const LocalInferenceException(
        LocalInferenceErrorKind.preprocessing,
        'Features contain NaN or infinity',
      );
    }

    final output = [List<double>.filled(1, 0)];
    try {
      await isolate.run([features.toList()], output);
    } on Object catch (e) {
      throw LocalInferenceException(
        LocalInferenceErrorKind.inference,
        'LiteRT inference failed: $e',
      );
    }
    final value = output[0][0];
    if (!value.isFinite) {
      throw const LocalInferenceException(
        LocalInferenceErrorKind.inference,
        'Model returned a non-finite value',
      );
    }
    return LocalPrediction(
      rawOutput: value,
      computedAt: DateTime.now(),
      isMock: false,
    );
  }

  @override
  Future<void> dispose() async {
    await _isolate?.close();
    _interpreter?.close();
    _isolate = null;
    _interpreter = null;
  }
}

bool listEquals(List<int> a, List<int> b) {
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}
