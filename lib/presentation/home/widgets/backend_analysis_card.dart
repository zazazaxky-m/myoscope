import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_theme.dart';
import '../../../models/analysis_result.dart';
import '../../../models/app_error.dart';
import '../../../models/session_status.dart';
import '../../widgets/notice_banner.dart';
import '../../widgets/section_card.dart';
import '../../widgets/stat_row.dart';
import '../../widgets/status_pill.dart';
import '../status_presentation.dart';

/// Server-side analysis. Shown separately from the local prediction and
/// never merged with it.
class BackendAnalysisCard extends StatelessWidget {
  const BackendAnalysisCard({
    super.key,
    required this.status,
    required this.result,
    required this.isMock,
    this.error,
  });

  final BackendAnalysisStatus status;
  final AnalysisResult? result;
  final bool isMock;
  final AppError? error;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final r = result;
    return SectionCard(
      title: 'Backend AI analysis',
      icon: Icons.cloud_outlined,
      trailing: StatusPill(label: status.label, tone: status.tone),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (isMock) ...[
            Text('Mock server: nothing is uploaded.', style: text.bodySmall),
            const SizedBox(height: AppSpacing.sm),
          ],
          if (r != null) ...[
            Text('Response from analysis service', style: text.labelLarge),
            if (r.isMock) ...[
              const SizedBox(height: AppSpacing.sm),
              const Align(
                alignment: Alignment.centerLeft,
                child: StatusPill(
                    label: 'Simulated. Not a medical analysis',
                    tone: StatusTone.pending),
              ),
            ],
            const SizedBox(height: AppSpacing.md),
            for (final entry in r.fields.entries)
              StatRow(entry.key, entry.value),
            Text('Received ${formatClock(r.receivedAt)}',
                style: text.bodySmall),
          ] else if (error == null)
            HintRow(
              icon: status == BackendAnalysisStatus.uploading ||
                      status == BackendAnalysisStatus.processing
                  ? Icons.hourglass_top
                  : Icons.hourglass_empty,
              message: _hint(status),
            ),
          if (error case final e?) ...[
            const SizedBox(height: AppSpacing.sm),
            NoticeBanner.error(e),
          ],
        ],
      ),
    );
  }

  static String _hint(BackendAnalysisStatus s) => switch (s) {
        BackendAnalysisStatus.uploading => 'Uploading the recording.',
        BackendAnalysisStatus.processing => 'Waiting for the analysis service.',
        BackendAnalysisStatus.skipped =>
          'Skipped: there is no valid recording to upload.',
        _ => 'After monitoring stops, the recording is sent to the analysis '
            'service. Its response will appear here.',
      };
}
