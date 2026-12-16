/// Build-time configuration, set with --dart-define.
abstract final class AppConfig {
  /// Mock mode uses a simulated device and a simulated backend.
  ///
  /// Defaults to true because no production Bluetooth or backend
  /// implementation exists yet. Build with --dart-define=MYOSCOPE_MOCK=false
  /// once they do.
  static const bool useMockServices =
      bool.fromEnvironment('MYOSCOPE_MOCK', defaultValue: true);
}
