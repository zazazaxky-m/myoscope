import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../home_view_model.dart';

/// Bottom sheet listing devices found by the current scan.
class DevicePickerSheet extends StatelessWidget {
  const DevicePickerSheet({super.key, required this.viewModel});

  final HomeViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) {
        final devices = viewModel.discoveredDevices;
        final scanning = viewModel.isScanning;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.xl,
              0,
              AppSpacing.xl,
              AppSpacing.xl,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                        child: Text('Select device', style: text.titleMedium)),
                    if (scanning)
                      const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                  ],
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  scanning
                      ? 'Searching for nearby devices'
                      : '${devices.length} found',
                  style: text.bodySmall,
                ),
                const SizedBox(height: AppSpacing.lg),
                if (devices.isEmpty)
                  _EmptyState(
                    scanning: scanning,
                    onRetry: viewModel.connectDevice,
                  )
                else
                  for (final device in devices)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      minVerticalPadding: AppSpacing.md,
                      leading:
                          const Icon(Icons.bluetooth, color: AppColors.primary),
                      title: Text(device.name, style: text.bodyLarge),
                      subtitle: Text(
                        device.isMock ? 'Simulated device' : device.id,
                        style: text.bodySmall,
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () {
                        Navigator.of(context).pop();
                        viewModel.selectDevice(device);
                      },
                    ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.scanning, required this.onRetry});

  final bool scanning;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.lg),
      child: Column(
        children: [
          Icon(
            scanning ? Icons.bluetooth_searching : Icons.bluetooth_disabled,
            size: 32,
            color: AppColors.textSecondary,
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            scanning
                ? 'Keep the device switched on and close to your phone.'
                : 'No device found. Check that it is switched on and nearby.',
            textAlign: TextAlign.center,
            style: text.bodyMedium,
          ),
          if (!scanning) ...[
            const SizedBox(height: AppSpacing.lg),
            OutlinedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: const Text('Search again'),
            ),
          ],
        ],
      ),
    );
  }
}
