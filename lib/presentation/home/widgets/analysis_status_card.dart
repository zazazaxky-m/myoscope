import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../models/analysis_result.dart';
import '../../../models/analysis_status.dart';
import '../../widgets/section_card.dart';
import '../../widgets/status_pill.dart';
import '../status_presentation.dart';

enum _StepState { upcoming, current, done, failed }

class AnalysisStatusCard extends StatelessWidget {
  const AnalysisStatusCard({
    super.key,
    required this.status,
    required this.failedDuring,
    required this.result,
  });

  final AnalysisStatus status;
  final AnalysisStatus? failedDuring;
  final AnalysisResult? result;

  static const _steps = [
    'Sending data',
    'Waiting for analysis',
    'Analyzing',
    'Result received'
  ];

  static int? _stepIndex(AnalysisStatus? s) => switch (s) {
        AnalysisStatus.sendingData || AnalysisStatus.uploading => 0,
        AnalysisStatus.waitingForAnalysis => 1,
        AnalysisStatus.analyzing => 2,
        AnalysisStatus.analysisCompleted => 3,
        AnalysisStatus.notConnected ||
        AnalysisStatus.analysisFailed ||
        null =>
          null,
      };

  _StepState _stateOf(int index) {
    if (status == AnalysisStatus.analysisCompleted) return _StepState.done;
    if (status == AnalysisStatus.analysisFailed) {
      final failedAt = _stepIndex(failedDuring);
      if (failedAt == null) return _StepState.upcoming;
      if (index < failedAt) return _StepState.done;
      return index == failedAt ? _StepState.failed : _StepState.upcoming;
    }
    final current = _stepIndex(status);
    if (current == null) return _StepState.upcoming;
    if (index < current) return _StepState.done;
    return index == current ? _StepState.current : _StepState.upcoming;
  }

  @override
  Widget build(BuildContext context) {
    final showTimeline = status != AnalysisStatus.notConnected;
    return SectionCard(
      title: 'Analysis',
      icon: Icons.insights,
      trailing: StatusPill(label: status.label, tone: status.tone),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (showTimeline) ...[
            for (var i = 0; i < _steps.length; i++)
              _TimelineStep(
                label: i == 0 && status == AnalysisStatus.uploading
                    ? 'Uploading remaining data'
                    : _steps[i],
                state: _stateOf(i),
                isLast: i == _steps.length - 1,
              ),
            const SizedBox(height: AppSpacing.lg),
            const Divider(),
            const SizedBox(height: AppSpacing.lg),
          ],
          _ResultArea(status: status, result: result),
        ],
      ),
    );
  }
}

class _TimelineStep extends StatelessWidget {
  const _TimelineStep({
    required this.label,
    required this.state,
    required this.isLast,
  });

  final String label;
  final _StepState state;
  final bool isLast;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final (icon, color, stateLabel) = switch (state) {
      _StepState.done => (Icons.check_circle, AppColors.success, 'done'),
      _StepState.current => (
          Icons.radio_button_checked,
          AppColors.pending,
          'in progress'
        ),
      _StepState.failed => (Icons.cancel, AppColors.error, 'failed'),
      _StepState.upcoming => (
          Icons.radio_button_unchecked,
          AppColors.border,
          'not started'
        ),
    };
    final emphasized =
        state == _StepState.current || state == _StepState.failed;

    return Semantics(
      label: '$label, $stateLabel',
      excludeSemantics: true,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Column(
            children: [
              Icon(icon, size: 20, color: color),
              if (!isLast)
                Container(
                    width: 2, height: AppSpacing.lg, color: AppColors.border),
            ],
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Text(
              label,
              style: emphasized
                  ? text.bodyLarge?.copyWith(fontWeight: AppType.strong)
                  : text.bodyMedium,
            ),
          ),
        ],
      ),
    );
  }
}

class _ResultArea extends StatelessWidget {
  const _ResultArea({required this.status, required this.result});

  final AnalysisStatus status;
  final AnalysisResult? result;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final r = result;

    if (r == null) {
      final message = switch (status) {
        AnalysisStatus.notConnected =>
          'Start streaming to send audio to the analysis service. '
              'The response will appear here.',
        AnalysisStatus.analysisFailed =>
          'No result for this session. Start streaming again to retry.',
        AnalysisStatus.analysisCompleted =>
          'The analysis service returned no result.',
        _ => 'Waiting for a response from the analysis service.',
      };
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.hourglass_empty,
              size: 20, color: AppColors.textSecondary),
          const SizedBox(width: AppSpacing.md),
          Expanded(child: Text(message, style: text.bodyMedium)),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Response from analysis service', style: text.labelLarge),
        if (r.isMock) ...[
          const SizedBox(height: AppSpacing.sm),
          const StatusPill(
            label: 'Simulated. Not a medical analysis',
            tone: StatusTone.pending,
          ),
        ],
        const SizedBox(height: AppSpacing.md),
        for (final entry in r.fields.entries)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(entry.key, style: text.bodySmall),
                Text(entry.value, style: text.bodyLarge),
              ],
            ),
          ),
        Text(
          'Received ${_time(r.receivedAt)}',
          style: text.bodySmall,
        ),
      ],
    );
  }

  static String _time(DateTime t) {
    String two(int v) => v.toString().padLeft(2, '0');
    return '${two(t.hour)}:${two(t.minute)}:${two(t.second)}';
  }
}
