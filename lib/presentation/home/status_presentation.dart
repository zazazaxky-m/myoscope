import 'package:flutter/painting.dart';

import '../../core/theme/app_colors.dart';
import '../../models/bluetooth_connection_state.dart';
import '../../models/session_status.dart';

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

extension MonitorStatePresentation on MonitorState {
  String get label => switch (this) {
        MonitorState.idle => 'Idle',
        MonitorState.ready => 'Ready',
        MonitorState.starting => 'Starting',
        MonitorState.monitoring => 'Live',
        MonitorState.stopping => 'Stopping',
        MonitorState.stopped => 'Stopped',
        MonitorState.interrupted => 'Interrupted',
      };

  StatusTone get tone => switch (this) {
        MonitorState.idle || MonitorState.stopped => StatusTone.neutral,
        MonitorState.ready => StatusTone.info,
        MonitorState.starting || MonitorState.stopping => StatusTone.pending,
        MonitorState.monitoring => StatusTone.success,
        MonitorState.interrupted => StatusTone.error,
      };
}

extension PlaybackStatusPresentation on PlaybackStatus {
  String get label => switch (this) {
        PlaybackStatus.inactive => 'Off',
        PlaybackStatus.playing => 'Playing on phone',
        PlaybackStatus.muted => 'Muted',
        PlaybackStatus.failed => 'Failed',
      };
}

extension RecordingStatusPresentation on RecordingStatus {
  String get label => switch (this) {
        RecordingStatus.none => 'No recording',
        RecordingStatus.recording => 'Recording',
        RecordingStatus.saving => 'Saving',
        RecordingStatus.saved => 'Saved',
        RecordingStatus.failed => 'Failed',
      };

  StatusTone get tone => switch (this) {
        RecordingStatus.none => StatusTone.neutral,
        RecordingStatus.recording => StatusTone.error,
        RecordingStatus.saving => StatusTone.pending,
        RecordingStatus.saved => StatusTone.success,
        RecordingStatus.failed => StatusTone.error,
      };
}

extension LocalAnalysisStatusPresentation on LocalAnalysisStatus {
  String get label => switch (this) {
        LocalAnalysisStatus.idle => 'Not started',
        LocalAnalysisStatus.waiting => 'After recording',
        LocalAnalysisStatus.running => 'Running',
        LocalAnalysisStatus.completed => 'Completed',
        LocalAnalysisStatus.failed => 'Failed',
        LocalAnalysisStatus.skipped => 'Skipped',
      };

  StatusTone get tone => switch (this) {
        LocalAnalysisStatus.idle ||
        LocalAnalysisStatus.waiting ||
        LocalAnalysisStatus.skipped =>
          StatusTone.neutral,
        LocalAnalysisStatus.running => StatusTone.pending,
        LocalAnalysisStatus.completed => StatusTone.success,
        LocalAnalysisStatus.failed => StatusTone.error,
      };
}

extension BackendAnalysisStatusPresentation on BackendAnalysisStatus {
  String get label => switch (this) {
        BackendAnalysisStatus.idle => 'Not started',
        BackendAnalysisStatus.waiting => 'After recording',
        BackendAnalysisStatus.uploading => 'Uploading',
        BackendAnalysisStatus.processing => 'Analyzing',
        BackendAnalysisStatus.completed => 'Completed',
        BackendAnalysisStatus.failed => 'Failed',
        BackendAnalysisStatus.skipped => 'Skipped',
      };

  StatusTone get tone => switch (this) {
        BackendAnalysisStatus.idle ||
        BackendAnalysisStatus.waiting ||
        BackendAnalysisStatus.skipped =>
          StatusTone.neutral,
        BackendAnalysisStatus.uploading ||
        BackendAnalysisStatus.processing =>
          StatusTone.pending,
        BackendAnalysisStatus.completed => StatusTone.success,
        BackendAnalysisStatus.failed => StatusTone.error,
      };
}

/// Display text for a server label. Wording follows the web dashboard.
({String text, String advice, StatusTone tone}) serverLabelPresentation(
        String code) =>
    switch (code) {
      'normal' => (
          text: 'Normal',
          advice: 'Bunyi jantung terdengar sesuai pola normal.',
          tone: StatusTone.success,
        ),
      'abnormal' => (
          text: 'Tidak normal',
          advice: 'Bunyi jantung terdengar berbeda dari pola normal. Ini belum '
              'tentu penyakit tertentu. Bicarakan dengan dokter.',
          tone: StatusTone.error,
        ),
      'poor_quality' => (
          text: 'Tidak terdeteksi',
          advice: 'Rekaman kurang jelas untuk dianalisis. Rekam ulang di '
              'tempat tenang dengan stetoskop menempel mantap di kulit.',
          tone: StatusTone.pending,
        ),
      // A newer server model: show its code rather than guess.
      _ => (
          text: code,
          advice: 'Bicarakan hasil ini dengan dokter.',
          tone: StatusTone.info,
        ),
    };

/// Known labels first, in a fixed order.
List<MapEntry<String, double>> orderedProbabilities(Map<String, double> p) {
  const order = ['normal', 'abnormal', 'poor_quality'];
  return [
    for (final code in order)
      if (p[code] case final v?) MapEntry(code, v),
    for (final e in p.entries)
      if (!order.contains(e.key)) e,
  ];
}

String formatBytes(int bytes) {
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}

/// m:ss
String formatDuration(Duration d) {
  final seconds = d.inSeconds;
  return '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}';
}

String formatClock(DateTime t) {
  String two(int v) => v.toString().padLeft(2, '0');
  return '${two(t.hour)}:${two(t.minute)}:${two(t.second)}';
}
