import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_theme.dart';
import '../../../models/app_error.dart';
import '../../../models/session_status.dart';
import '../../../services/inference/local_inference_service.dart';
import '../../widgets/notice_banner.dart';
import '../../widgets/section_card.dart';
import '../../widgets/stat_row.dart';
import '../../widgets/status_pill.dart';
import '../status_presentation.dart';

/// On-device model result. The model's output meaning and threshold are not
/// confirmed, so no label (e.g. "MI" / "Normal") is ever derived here.
class LocalPredictionCard extends StatelessWidget {
  const LocalPredictionCard({
    super.key,
    required this.modelStatus,
    required this.status,
    required this.prediction,
    required this.showRawOutput,
    this.error,
  });

  final ModelStatus modelStatus;
  final LocalAnalysisStatus status;
  final LocalPrediction? prediction;
  final bool showRawOutput;
  final AppError? error;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final p = prediction;
    return SectionCard(
      title: 'Local AI prediction',
      icon: Icons.memory,
      trailing: StatusPill(label: status.label, tone: status.tone),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          StatRow(
              'On-device model',
              switch (modelStatus) {
                ModelStatus.loading => 'Loading',
                ModelStatus.ready => 'Ready',
                ModelStatus.unavailable => 'Unavailable',
              }),
          if (p != null) ...[
            const SizedBox(height: AppSpacing.sm),
            if (p.isMock)
              const Align(
                alignment: Alignment.centerLeft,
                child: StatusPill(
                    label: 'Simulated. No model was run',
                    tone: StatusTone.pending),
              )
            else if (showRawOutput && p.rawOutput != null) ...[
              const Align(
                alignment: Alignment.centerLeft,
                child: StatusPill(
                    label: 'Debug only. Not a diagnosis',
                    tone: StatusTone.pending),
              ),
              const SizedBox(height: AppSpacing.md),
              StatRow('Raw model output', p.rawOutput!.toStringAsFixed(4)),
            ] else
              Text(
                'The on-device model ran on this recording. Its result is '
                'not shown until its meaning is confirmed by the model team.',
                style: text.bodyMedium,
              ),
            const SizedBox(height: AppSpacing.sm),
            Text('Computed ${formatClock(p.computedAt)}',
                style: text.bodySmall),
          ] else if (error == null)
            Text(_hint(status), style: text.bodySmall),
          const SizedBox(height: AppSpacing.sm),
          Text(
            'Unconfirmed model. Not a medical diagnosis.',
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

  static String _hint(LocalAnalysisStatus s) => switch (s) {
        LocalAnalysisStatus.running => 'Running the model on this phone.',
        LocalAnalysisStatus.skipped =>
          'Skipped: no valid recording or no model.',
        _ => 'Runs on the phone after the recording is saved '
            '(needs at least 3 s of audio).',
      };
}
