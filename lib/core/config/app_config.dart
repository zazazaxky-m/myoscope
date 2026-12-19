import 'package:flutter/foundation.dart';

import '../../services/inference/legacy_mfcc.dart';

/// Build-time configuration, set with --dart-define.
abstract final class AppConfig {
  static const String _mock = String.fromEnvironment('MYOSCOPE_MOCK');

  /// Mock mode simulates the stethoscope, the model and the server.
  /// Default: on for web and desktop (no Bluetooth audio bridge there),
  /// off on Android and iOS. Override with --dart-define=MYOSCOPE_MOCK=true
  /// or false.
  static bool get useMockServices {
    if (_mock.isNotEmpty) return _mock == 'true';
    if (kIsWeb) return true;
    return !(defaultTargetPlatform == TargetPlatform.android ||
        defaultTargetPlatform == TargetPlatform.iOS);
  }

  /// Shows the raw local model output. On in debug builds only, because the
  /// output's meaning is not confirmed by the model team.
  static const bool showRawModelOutput = bool.fromEnvironment(
      'MYOSCOPE_SHOW_RAW_OUTPUT',
      defaultValue: kDebugMode);

  /// Standard deviation used for feature normalisation (pending model team).
  static const StdMode featureStdMode = StdMode.population;

  static const String modelAsset = 'assets/models/model.tflite';
}
