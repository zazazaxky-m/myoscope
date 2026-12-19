import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../models/bluetooth_device_model.dart';

/// Lists paired devices. Only a device whose Bluetooth audio link is up can
/// be chosen, as in the legacy app.
class DevicePickerSheet extends StatelessWidget {
  const DevicePickerSheet({
    super.key,
    required this.devices,
    required this.onSelect,
  });

  final List<BluetoothDeviceModel> devices;
  final ValueChanged<BluetoothDeviceModel> onSelect;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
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
            Text('Select device', style: text.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            Text(
              'Paired devices. Connect the stethoscope in your phone\'s '
              'Bluetooth settings first if it shows as not connected.',
              style: text.bodySmall,
            ),
            const SizedBox(height: AppSpacing.lg),
            Flexible(
              child: ListView(
                shrinkWrap: true,
                children: [
                  for (final device in devices)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      minVerticalPadding: AppSpacing.md,
                      enabled: device.isAudioConnected,
                      leading: Icon(
                        device.isAudioConnected
                            ? Icons.bluetooth_connected
                            : Icons.bluetooth,
                        color: device.isAudioConnected
                            ? AppColors.primary
                            : AppColors.textSecondary,
                      ),
                      title: Text(device.name, style: text.bodyLarge),
                      subtitle: Text(
                        device.isMock
                            ? 'Simulated device'
                            : device.isAudioConnected
                                ? 'Connected'
                                : 'Paired, not connected',
                        style: text.bodySmall,
                      ),
                      trailing: device.isAudioConnected
                          ? const Icon(Icons.chevron_right)
                          : null,
                      onTap: () {
                        Navigator.of(context).pop();
                        onSelect(device);
                      },
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
