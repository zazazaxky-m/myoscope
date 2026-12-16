import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../models/audio_stream_state.dart';
import '../../../models/pipeline_stats.dart';
import '../../widgets/data_activity_indicator.dart';
import '../../widgets/section_card.dart';
import '../../widgets/status_pill.dart';
import '../status_presentation.dart';

class StreamingStatusCard extends StatelessWidget {
  const StreamingStatusCard({
    super.key,
    required this.state,
    required this.stats,
    required this.receivingData,
  });

  final AudioStreamState state;
  final PipelineStats stats;
  final bool receivingData;

  @override
  Widget build(BuildContext context) {
    final hasData = stats.packetsReceived > 0;
    return SectionCard(
      title: 'Audio stream',
      icon: Icons.graphic_eq,
      trailing: StatusPill(label: state.label, tone: state.tone),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DataActivityIndicator(active: receivingData),
          if (hasData) ...[
            const SizedBox(height: AppSpacing.lg),
            const Divider(),
            const SizedBox(height: AppSpacing.lg),
            _StatRow('Received', formatBytes(stats.bytesReceived)),
            _StatRow('Packets', '${stats.packetsReceived}'),
            _StatRow('Sent to analysis', formatBytes(stats.bytesSent)),
            if (stats.missingChunks > 0)
              _StatRow(
                'Missing packets',
                '${stats.missingChunks}',
                valueColor: AppColors.pending,
              ),
            if (stats.invalidPackets > 0)
              _StatRow(
                'Invalid packets',
                '${stats.invalidPackets}',
                valueColor: AppColors.pending,
              ),
          ] else ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              _emptyHint(state),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ],
      ),
    );
  }

  static String _emptyHint(AudioStreamState state) => switch (state) {
        AudioStreamState.idle => 'Connect the device to stream audio.',
        AudioStreamState.ready =>
          'Place the stethoscope, then tap Start streaming.',
        AudioStreamState.streaming => 'Waiting for audio from the device.',
        AudioStreamState.interrupted ||
        AudioStreamState.stopped =>
          'No audio was received in this session.',
      };
}

class _StatRow extends StatelessWidget {
  const _StatRow(this.label, this.value, {this.valueColor});

  final String label;
  final String value;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Row(
        children: [
          Expanded(child: Text(label, style: text.bodyMedium)),
          Text(
            value,
            style: text.bodyLarge?.copyWith(
              fontWeight: AppType.strong,
              color: valueColor,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}
