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
    this.onRetry,
  });

  final BackendAnalysisStatus status;
  final AnalysisResult? result;
  final bool isMock;
  final AppError? error;

  /// Null when there is nothing to send again.
  final VoidCallback? onRetry;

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
            if (r.isMock) ...[
              const SizedBox(height: AppSpacing.sm),
              const Align(
                alignment: Alignment.centerLeft,
                child: StatusPill(
                    label: 'Simulated. Not a medical analysis',
                    tone: StatusTone.pending),
              ),
            ],
            if (r.labelCode case final code?)
              _ServerLabel(code: code, probabilities: r.probabilities),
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
              message: _hint(status, canSend: onRetry != null),
            ),
          if (error case final e?) ...[
            const SizedBox(height: AppSpacing.sm),
            NoticeBanner.error(e),
          ],
          if (onRetry case final retry?) ...[
            const SizedBox(height: AppSpacing.md),
            OutlinedButton(
              onPressed: retry,
              child: Text(status == BackendAnalysisStatus.skipped
                  ? 'Send recording'
                  : 'Try again'),
            ),
          ],
        ],
      ),
    );
  }

  static String _hint(BackendAnalysisStatus s, {required bool canSend}) =>
      switch (s) {
        BackendAnalysisStatus.uploading => 'Uploading the recording.',
        BackendAnalysisStatus.processing => 'Waiting for the analysis service.',
        BackendAnalysisStatus.skipped when canSend =>
          'Not sent: you have not agreed to server analysis yet.',
        BackendAnalysisStatus.skipped =>
          'Skipped: there is no valid recording to upload.',
        _ => 'After monitoring stops, the recording is sent to the analysis '
            'service. Its response will appear here.',
      };
}

class _ServerLabel extends StatelessWidget {
  const _ServerLabel({required this.code, required this.probabilities});

  final String code;
  final Map<String, double> probabilities;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final label = serverLabelPresentation(code);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(label.text,
            style: text.titleLarge?.copyWith(color: label.tone.foreground)),
        const SizedBox(height: AppSpacing.xs),
        Text(label.advice, style: text.bodyMedium),
        const SizedBox(height: AppSpacing.md),
        for (final e in orderedProbabilities(probabilities))
          StatRow(serverLabelPresentation(e.key).text,
              '${(e.value * 100).toStringAsFixed(1)}%'),
        Text(
          'Hasil AI adalah alat bantu, bukan diagnosis medis. Perlu '
          'verifikasi dokter.',
          style: text.bodySmall,
        ),
      ],
    );
  }
}
