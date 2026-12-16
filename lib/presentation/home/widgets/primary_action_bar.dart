import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../home_view_model.dart';

/// The one main action for the current state, kept in the thumb zone.
class PrimaryActionBar extends StatelessWidget {
  const PrimaryActionBar({
    super.key,
    required this.action,
    required this.onConnect,
    required this.onStart,
    required this.onStop,
  });

  final PrimaryAction action;
  final VoidCallback onConnect;
  final VoidCallback onStart;
  final VoidCallback onStop;

  @override
  Widget build(BuildContext context) {
    final (label, icon, onPressed) = switch (action) {
      PrimaryAction.connect => ('Connect device', Icons.bluetooth, onConnect),
      PrimaryAction.searching => ('Searching', null, null),
      PrimaryAction.connecting => ('Connecting', null, null),
      PrimaryAction.startStreaming => (
          'Start streaming',
          Icons.play_arrow,
          onStart
        ),
      PrimaryAction.startingStream => ('Starting', null, null),
      PrimaryAction.stopStreaming => ('Stop streaming', Icons.stop, onStop),
      PrimaryAction.analysisInProgress => ('Analysis in progress', null, null),
    };

    return Container(
      decoration: const BoxDecoration(
        color: AppColors.surface,
        border: Border(top: BorderSide(color: AppColors.border)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: FilledButton(
            onPressed: onPressed,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (icon != null)
                  Icon(icon, size: 20)
                else
                  const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                const SizedBox(width: AppSpacing.sm),
                Text(label),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
