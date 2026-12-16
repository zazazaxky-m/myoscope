import 'package:flutter/painting.dart';

import '../../core/theme/app_colors.dart';
import '../../models/analysis_status.dart';
import '../../models/audio_stream_state.dart';
import '../../models/bluetooth_connection_state.dart';

/// Semantic colour of a status. Strong colours only for real states.
enum StatusTone {
  neutral(AppColors.neutral, AppColors.neutralTint),
  info(AppColors.primary, AppColors.primaryTint),
  success(AppColors.success, AppColors.successTint),
  pending(AppColors.pending, AppColors.pendingTint),
  error(AppColors.error, AppColors.errorTint);

  const StatusTone(this.foreground, this.background);

  final Color foreground;
  final Color background;
}

extension BluetoothConnectionStatePresentation on BluetoothConnectionState {
  String get label => switch (this) {
        BluetoothConnectionState.disconnected => 'Not connected',
        BluetoothConnectionState.bluetoothDisabled => 'Bluetooth off',
        BluetoothConnectionState.permissionRequired => 'Permission needed',
        BluetoothConnectionState.scanning => 'Searching',
        BluetoothConnectionState.connecting => 'Connecting',
        BluetoothConnectionState.connected => 'Connected',
        BluetoothConnectionState.connectionFailed => 'Connection failed',
      };

  StatusTone get tone => switch (this) {
        BluetoothConnectionState.disconnected => StatusTone.neutral,
        BluetoothConnectionState.scanning ||
        BluetoothConnectionState.connecting ||
        BluetoothConnectionState.permissionRequired =>
          StatusTone.pending,
        BluetoothConnectionState.connected => StatusTone.success,
        BluetoothConnectionState.bluetoothDisabled ||
        BluetoothConnectionState.connectionFailed =>
          StatusTone.error,
      };
}

extension AudioStreamStatePresentation on AudioStreamState {
  String get label => switch (this) {
        AudioStreamState.idle => 'Idle',
        AudioStreamState.ready => 'Ready',
        AudioStreamState.streaming => 'Streaming',
        AudioStreamState.interrupted => 'Interrupted',
        AudioStreamState.stopped => 'Stopped',
      };

  StatusTone get tone => switch (this) {
        AudioStreamState.idle || AudioStreamState.stopped => StatusTone.neutral,
        AudioStreamState.ready => StatusTone.info,
        AudioStreamState.streaming => StatusTone.success,
        AudioStreamState.interrupted => StatusTone.error,
      };
}

extension AnalysisStatusPresentation on AnalysisStatus {
  String get label => switch (this) {
        AnalysisStatus.notConnected => 'Not connected',
        AnalysisStatus.sendingData => 'Sending data',
        AnalysisStatus.uploading => 'Uploading',
        AnalysisStatus.waitingForAnalysis => 'Waiting',
        AnalysisStatus.analyzing => 'Analyzing',
        AnalysisStatus.analysisCompleted => 'Completed',
        AnalysisStatus.analysisFailed => 'Failed',
      };

  StatusTone get tone => switch (this) {
        AnalysisStatus.notConnected => StatusTone.neutral,
        AnalysisStatus.sendingData ||
        AnalysisStatus.uploading ||
        AnalysisStatus.waitingForAnalysis ||
        AnalysisStatus.analyzing =>
          StatusTone.pending,
        AnalysisStatus.analysisCompleted => StatusTone.success,
        AnalysisStatus.analysisFailed => StatusTone.error,
      };
}

String formatBytes(int bytes) {
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}
