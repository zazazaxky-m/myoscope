import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../models/app_error.dart';
import '../../../models/bluetooth_connection_state.dart';
import '../../../models/session_status.dart';
import '../../widgets/data_activity_indicator.dart';
import '../../widgets/notice_banner.dart';
import '../../widgets/section_card.dart';
import '../../widgets/stat_row.dart';
import '../../widgets/status_pill.dart';
import '../status_presentation.dart';

class LiveMonitoringCard extends StatelessWidget {
  const LiveMonitoringCard({
    super.key,
    required this.state,
    required this.elapsed,
    required this.playback,
    required this.muted,
    required this.level,
    required this.receivingData,
    required this.onToggleMute,
    this.error,
    this.playbackError,
  });

  final MonitorState state;
  final Duration elapsed;
  final PlaybackStatus playback;
  final bool muted;
  final double level;
  final bool receivingData;
  final VoidCallback onToggleMute;
  final AppError? error;
  final AppError? playbackError;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final live = state == MonitorState.monitoring;
    return SectionCard(
      title: 'Live monitoring',
      icon: Icons.hearing,
      trailing: StatusPill(label: state.label, tone: state.tone),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  formatDuration(elapsed),
                  style: text.headlineSmall?.copyWith(
                    fontWeight: AppType.strong,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                  semanticsLabel:
                      'Monitoring time ${elapsed.inSeconds} seconds',
                ),
              ),
              _MuteButton(muted: muted, onPressed: onToggleMute),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          _LevelMeter(level: live ? level : 0),
          const SizedBox(height: AppSpacing.md),
          DataActivityIndicator(active: receivingData),
          const SizedBox(height: AppSpacing.lg),
          StatRow(
            'Phone speaker',
            live ? playback.label : (muted ? 'Muted' : 'Off'),
            valueColor:
                playback == PlaybackStatus.failed ? AppColors.error : null,
          ),
          if (!live && error == null) Text(_hint(state), style: text.bodySmall),
          if (error case final e?) ...[
            const SizedBox(height: AppSpacing.sm),
            NoticeBanner.error(e),
          ],
          if (playbackError case final e? when live) ...[
            const SizedBox(height: AppSpacing.sm),
            NoticeBanner.error(e),
          ],
        ],
      ),
    );
  }

  static String _hint(MonitorState state) => switch (state) {
        MonitorState.idle => 'Connect the device to listen live.',
        MonitorState.ready =>
          'Place the stethoscope, then tap Start monitoring. Mute only '
              'silences the phone speaker; recording continues.',
        MonitorState.starting => 'Opening the device audio.',
        MonitorState.stopping => 'Finishing the recording.',
        MonitorState.stopped ||
        MonitorState.interrupted =>
          'Session ended. Tap Start monitoring for a new recording.',
        MonitorState.monitoring => '',
      };
}

class _MuteButton extends StatelessWidget {
  const _MuteButton({required this.muted, required this.onPressed});

  final bool muted;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(
        foregroundColor: muted ? AppColors.pending : AppColors.textPrimary,
        minimumSize: const Size(kMinTouchTarget * 2, kMinTouchTarget),
      ),
      icon: Icon(muted ? Icons.volume_off : Icons.volume_up, size: 20),
      label: Text(muted ? 'Unmute' : 'Mute'),
    );
  }
}

class _LevelMeter extends StatelessWidget {
  const _LevelMeter({required this.level});

  final double level;

  @override
  Widget build(BuildContext context) {
    final value = level.clamp(0.0, 1.0);
    return Semantics(
      label: 'Input level ${(value * 100).round()} percent',
      excludeSemantics: true,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(AppRadius.pill),
        child: LinearProgressIndicator(
          value: value,
          minHeight: AppSpacing.sm,
          backgroundColor: AppColors.neutralTint,
          color: value > 0.95 ? AppColors.pending : AppColors.primary,
        ),
      ),
    );
  }
}
