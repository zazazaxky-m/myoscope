import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';

/// Shows whether packets are actually arriving. A softly pulsing dot while
/// data flows; a static grey dot otherwise. This is not a waveform and does
/// not represent the signal itself.
class DataActivityIndicator extends StatefulWidget {
  const DataActivityIndicator({super.key, required this.active});

  final bool active;

  @override
  State<DataActivityIndicator> createState() => _DataActivityIndicatorState();
}

class _DataActivityIndicatorState extends State<DataActivityIndicator>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 800),
    lowerBound: 0.35,
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(DataActivityIndicator oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  void _sync() {
    final animate =
        widget.active && !MediaQuery.of(context).disableAnimations;
    if (animate && !_controller.isAnimating) {
      _controller.repeat(reverse: true);
    } else if (!animate) {
      _controller.stop();
      _controller.value = _controller.upperBound;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final color = widget.active ? AppColors.success : AppColors.border;
    final label = widget.active ? 'Receiving data' : 'No data received';
    return Semantics(
      label: label,
      excludeSemantics: true,
      child: Row(
        children: [
          FadeTransition(
            opacity: _controller,
            child: Container(
              width: 12,
              height: 12,
              decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          Text(
            label,
            style: Theme.of(context).textTheme.bodyLarge,
          ),
        ],
      ),
    );
  }
}
