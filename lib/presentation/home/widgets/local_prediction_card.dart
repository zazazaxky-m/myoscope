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

/// On-device model result: a quick first indication of MI, using the legacy
/// app's threshold. Always shown as unverified, never as "normal", because
/// the model only looks for MI.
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
            else if (p.indicatesMi case final mi?) ...[
              Text(
                mi ? 'Terindikasi MI' : 'Tidak terindikasi MI',
                style: text.titleLarge?.copyWith(
                    color:
                        (mi ? StatusTone.error : StatusTone.info).foreground),
              ),
              if (showRawOutput) ...[
                const SizedBox(height: AppSpacing.sm),
                StatRow('Raw model output (debug)',
                    p.rawOutput!.toStringAsFixed(4)),
              ],
            ],
            const SizedBox(height: AppSpacing.sm),
            Text('Computed ${formatClock(p.computedAt)}',
                style: text.bodySmall),
          ] else if (error == null)
            Text(_hint(status), style: text.bodySmall),
          const SizedBox(height: AppSpacing.sm),
          Text(
            'Hasil awal AI di HP, bukan diagnosis medis. Perlu verifikasi '
            'dokter.',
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
