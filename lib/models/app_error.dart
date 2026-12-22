import 'package:flutter/foundation.dart';

enum AppErrorKind {
  bluetoothDisabled(
    'Bluetooth is off',
    'Turn on Bluetooth in your phone settings, then try again.',
  ),
  bluetoothUnsupported(
    'Bluetooth unavailable',
    'This phone has no usable Bluetooth.',
  ),
  permissionDenied(
    'Permission needed',
    'Allow Bluetooth and microphone access for this app in Settings.',
  ),
  deviceNotFound(
    'Device not found',
    'Pair the stethoscope in your phone\'s Bluetooth settings, switch it on, then try again.',
  ),
  deviceNotConnected(
    'Device not active',
    'The stethoscope is paired but not connected. Switch it on and connect it in Bluetooth settings.',
  ),
  connectionFailed(
    'Connection failed',
    "Couldn't connect to the device. Try again.",
  ),
  deviceDisconnected(
    'Device disconnected',
    'The device is no longer connected. Connect again to continue.',
  ),
  audioInputUnavailable(
    'Audio input unavailable',
    "The stethoscope's audio channel didn't open. Check the device and try again.",
  ),
  streamInterrupted(
    'Monitoring interrupted',
    'Audio stopped unexpectedly. The audio recorded so far was kept.',
  ),
  playbackFailed(
    'Live playback failed',
    'Audio could not be played on the phone. Recording continues.',
  ),
  recordingFailed(
    'Recording failed',
    'The recording could not be saved. Live monitoring is not affected.',
  ),
  modelUnavailable(
    'Model unavailable',
    'The on-device model could not be loaded.',
  ),
  preprocessingFailed(
    'Preprocessing failed',
    'The recording could not be prepared for the on-device model.',
  ),
  localInferenceFailed(
    'Local prediction failed',
    'The on-device model could not run on this recording.',
  ),
  networkUnavailable(
    'No connection',
    "Couldn't reach the analysis server. Check your internet connection.",
  ),
  recordingTooShort(
    'Recording too short',
    'The analysis server needs at least 3 seconds. Record again.',
  ),
  recordingTooLong(
    'Recording too long',
    'The analysis server accepts at most 2 minutes. Record again.',
  ),
  serverUnavailable(
    'Server unavailable',
    'The analysis server has a problem. The recording is still saved on this phone; try again later.',
  ),
  analysisDelayed(
    'Still being analyzed',
    'The recording reached the server, but its analysis is taking longer than usual. Check again later.',
  ),
  uploadFailed(
    'Upload failed',
    "The recording couldn't be uploaded. It is still saved on this phone.",
  ),
  backendAnalysisFailed(
    'Server analysis failed',
    'The analysis server reported an error for this recording.',
  ),
  invalidBackendResponse(
    'Unexpected server response',
    'The analysis server sent a response the app could not read.',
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
