import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../models/app_error.dart';
import '../../../models/recording_info.dart';
import '../../../models/session_status.dart';
import '../../../services/playback/recording_player.dart';
import '../../widgets/notice_banner.dart';
import '../../widgets/section_card.dart';
import '../../widgets/stat_row.dart';
import '../../widgets/status_pill.dart';
import '../status_presentation.dart';

class RecordingCard extends StatelessWidget {
  const RecordingCard({
    super.key,
    required this.status,
    required this.recording,
    required this.liveDuration,
    required this.player,
    required this.replayEnabled,
    this.error,
  });

  final RecordingStatus status;
  final RecordingInfo? recording;
  final Duration liveDuration;
  final RecordingPlayer player;

  /// Replay is disabled while live monitoring is running.
  final bool replayEnabled;
  final AppError? error;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final r = recording;
    return SectionCard(
      title: 'Recording',
      icon: Icons.fiber_manual_record,
      trailing: StatusPill(label: status.label, tone: status.tone),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (status == RecordingStatus.recording)
            StatRow('Recorded', formatDuration(liveDuration))
          else if (r != null) ...[
            StatRow('Duration', formatDuration(r.duration)),
            StatRow('Format', r.format.toString()),
            StatRow('Size', formatBytes(r.dataBytes + 44)),
            if (r.isMock)
              Text('Simulated audio (mock mode)', style: text.bodySmall),
            const SizedBox(height: AppSpacing.md),
            _Player(
              player: player,
              duration: r.duration,
              enabled: replayEnabled,
              simulated: r.isMock,
            ),
          ] else if (error == null)
            Text(
              'Each monitoring session is saved as a WAV recording of the '
              'original device audio. Only the latest recording is kept.',
              style: text.bodySmall,
            ),
          if (error case final e?) ...[
            const SizedBox(height: AppSpacing.sm),
            NoticeBanner.error(e),
          ],
        ],
      ),
    );
  }
}

class _Player extends StatefulWidget {
  const _Player({
    required this.player,
    required this.duration,
    required this.enabled,
    required this.simulated,
  });

  final RecordingPlayer player;
  final Duration duration;
  final bool enabled;
  final bool simulated;

  @override
  State<_Player> createState() => _PlayerState();
}

class _PlayerState extends State<_Player> {
  StreamSubscription<PlayerSnapshot>? _sub;
  PlayerSnapshot _snap = const PlayerSnapshot();
  double? _dragMs;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _sub = widget.player.snapshots.listen(
      (s) => setState(() => _snap = s),
      onError: (Object _) => setState(() => _failed = true),
    );
  }

  @override
  void dispose() {
    unawaited(_sub?.cancel());
    super.dispose();
  }

  Future<void> _guard(Future<void> Function() action) async {
    try {
      await action();
    } on Object {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final total =
        _snap.duration > Duration.zero ? _snap.duration : widget.duration;
    final totalMs = total.inMilliseconds.toDouble();
    final posMs = (_dragMs ?? _snap.position.inMilliseconds.toDouble())
        .clamp(0.0, totalMs > 0 ? totalMs : 0.0);
    final enabled = widget.enabled && !_failed && totalMs > 0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            IconButton.filledTonal(
              tooltip: _snap.playing ? 'Pause' : 'Play',
              onPressed: enabled
                  ? () => _guard(
                      _snap.playing ? widget.player.pause : widget.player.play)
                  : null,
              icon: Icon(_snap.playing ? Icons.pause : Icons.play_arrow),
              constraints: const BoxConstraints(
                minWidth: kMinTouchTarget,
                minHeight: kMinTouchTarget,
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            IconButton(
              tooltip: 'Replay from start',
              onPressed: enabled ? () => _guard(widget.player.replay) : null,
              icon: const Icon(Icons.replay),
              constraints: const BoxConstraints(
                minWidth: kMinTouchTarget,
                minHeight: kMinTouchTarget,
              ),
            ),
            Expanded(
              child: Slider(
                value: posMs,
                max: totalMs > 0 ? totalMs : 1,
                onChanged: enabled ? (v) => setState(() => _dragMs = v) : null,
                onChangeEnd: enabled
                    ? (v) {
                        setState(() => _dragMs = null);
                        unawaited(_guard(() => widget.player
                            .seek(Duration(milliseconds: v.round()))));
                      }
                    : null,
                semanticFormatterCallback: (v) =>
                    '${formatDuration(Duration(milliseconds: v.round()))} of '
                    '${formatDuration(total)}',
              ),
            ),
          ],
        ),
        Row(
          children: [
            Text(
              '${formatDuration(Duration(milliseconds: posMs.round()))} / '
              '${formatDuration(total)}',
              style: text.bodySmall?.copyWith(
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: widget.simulated
                  ? Text(
                      'Silent in mock mode',
                      textAlign: TextAlign.end,
                      style: text.bodySmall,
                    )
                  : const SizedBox.shrink(),
            ),
          ],
        ),
        if (_failed) ...[
          const SizedBox(height: AppSpacing.sm),
          Text(
            'Replay is unavailable for this recording.',
            style: text.bodySmall?.copyWith(color: AppColors.error),
          ),
        ] else if (!widget.enabled) ...[
          const SizedBox(height: AppSpacing.sm),
          Text('Replay is available when monitoring stops.',
              style: text.bodySmall),
        ],
      ],
    );
  }
}
