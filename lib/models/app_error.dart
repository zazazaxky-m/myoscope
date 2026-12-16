import 'package:flutter/foundation.dart';

enum AppErrorKind {
  bluetoothDisabled(
    'Bluetooth is off',
    'Turn on Bluetooth in your phone settings, then try again.',
  ),
  permissionDenied(
    'Bluetooth permission needed',
    'Allow Bluetooth access for this app in Settings so it can find the device.',
  ),
  deviceNotFound(
    'Device not found',
    'Make sure the device is switched on and close to your phone, then search again.',
  ),
  connectionFailed(
    'Connection failed',
    "Couldn't connect to the device. Try again.",
  ),
  deviceDisconnected(
    'Device disconnected',
    'The device is no longer connected. Connect again to continue.',
  ),
  streamInterrupted(
    'Streaming interrupted',
    'Audio streaming stopped unexpectedly. No result was produced for this session.',
  ),
  backendUnavailable(
    'Analysis service unavailable',
    "Couldn't reach the analysis service. Check your internet connection and try again.",
  ),
  transmissionFailed(
    'Data transmission failed',
    "Audio data couldn't be sent. The session was stopped.",
  ),
  analysisFailed(
    'Analysis failed',
    'The analysis service reported an error for this session.',
  );

  const AppErrorKind(this.title, this.message);

  final String title;
  final String message;
}

@immutable
class AppError implements Exception {
  const AppError(this.kind, {this.detail});

  final AppErrorKind kind;

  /// Optional technical detail. Never contains audio data or patient data.
  final String? detail;

  @override
  String toString() =>
      'AppError(${kind.name}${detail == null ? '' : ': $detail'})';
}
