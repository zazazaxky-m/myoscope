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

  /// TEST ONLY. The legacy heart-sound filter (25–100 Hz) on live playback.
  /// Phone speakers barely reproduce that band, so testing with ordinary
  /// sound (e.g. a headset microphone and music) needs it off:
  /// --dart-define=MYOSCOPE_PLAYBACK_FILTER=false. Recording is never filtered.
  static const bool playbackFilter =
      bool.fromEnvironment('MYOSCOPE_PLAYBACK_FILTER', defaultValue: true);

  /// Analysis server. Override for a local or staging server.
  static const String apiBaseUrl = String.fromEnvironment('MYOSCOPE_API_URL',
      defaultValue: 'https://myoscope.zacky.cloud');

  /// Keeps the server simulated while the rest is real, so that Bluetooth
  /// tests don't send recordings.
  static const bool mockBackend = bool.fromEnvironment('MYOSCOPE_MOCK_BACKEND');

  /// Limits of the server (detection-service).
  static const Duration minUploadDuration = Duration(seconds: 3);
  static const Duration maxUploadDuration = Duration(seconds: 120);

  static const String modelAsset = 'assets/models/model.tflite';
}
