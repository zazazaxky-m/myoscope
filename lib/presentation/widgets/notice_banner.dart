import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_theme.dart';
import '../../models/app_error.dart';
import '../home/status_presentation.dart';

/// Tinted message box used for errors and the mock-mode notice.
class NoticeBanner extends StatelessWidget {
  const NoticeBanner({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    required this.tone,
    this.onDismiss,
  });

  factory NoticeBanner.error(AppError error, {VoidCallback? onDismiss}) {
    return NoticeBanner(
      icon: Icons.error_outline,
      title: error.kind.title,
      message: error.kind.message,
      tone: StatusTone.error,
      onDismiss: onDismiss,
    );
  }

  final IconData icon;
  final String title;
  final String message;
  final StatusTone tone;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Semantics(
      liveRegion: tone == StatusTone.error,
      child: Container(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.xs,
          AppSpacing.md,
        ),
        decoration: BoxDecoration(
          color: tone.background,
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Icon(icon, size: 20, color: tone.foreground),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.only(right: AppSpacing.md),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: text.labelLarge?.copyWith(color: tone.foreground),
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(message, style: text.bodySmall),
                  ],
                ),
              ),
            ),
            if (onDismiss != null)
              IconButton(
                onPressed: onDismiss,
                tooltip: 'Dismiss',
                icon: const Icon(Icons.close, size: 20),
                color: tone.foreground,
                constraints: const BoxConstraints(
                  minWidth: kMinTouchTarget,
                  minHeight: kMinTouchTarget,
                ),
              ),
          ],
        ),
      ),
    );
  }
}
