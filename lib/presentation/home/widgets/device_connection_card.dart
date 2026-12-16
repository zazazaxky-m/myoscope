import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../models/bluetooth_connection_state.dart';
import '../../../models/bluetooth_device_model.dart';
import '../../widgets/section_card.dart';
import '../../widgets/status_pill.dart';
import '../status_presentation.dart';

class DeviceConnectionCard extends StatelessWidget {
  const DeviceConnectionCard({
    super.key,
    required this.state,
    required this.device,
    required this.onDisconnect,
  });

  final BluetoothConnectionState state;
  final BluetoothDeviceModel? device;
  final VoidCallback onDisconnect;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final connected = state == BluetoothConnectionState.connected;
    final name = device?.name ?? 'No device connected';

    return SectionCard(
      title: 'Device',
      icon: Icons.sensors,
      trailing: StatusPill(label: state.label, tone: state.tone),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(name, style: text.bodyLarge),
                const SizedBox(height: AppSpacing.xs),
                Text(_hint(state, device), style: text.bodySmall),
              ],
            ),
          ),
          if (connected) ...[
            const SizedBox(width: AppSpacing.md),
            OutlinedButton(
              onPressed: onDisconnect,
              style: OutlinedButton.styleFrom(
                foregroundColor: AppColors.textPrimary,
              ),
              child: const Text('Disconnect'),
            ),
          ],
        ],
      ),
    );
  }

  static String _hint(BluetoothConnectionState state, BluetoothDeviceModel? d) {
    return switch (state) {
      BluetoothConnectionState.connected =>
        d?.isMock == true ? 'Simulated device (mock mode)' : 'Ready to stream',
      BluetoothConnectionState.connecting => 'Establishing a secure link',
      BluetoothConnectionState.scanning => 'Looking for nearby devices',
      BluetoothConnectionState.bluetoothDisabled =>
        'Turn on Bluetooth to continue',
      BluetoothConnectionState.permissionRequired =>
        'Bluetooth access is required',
      BluetoothConnectionState.connectionFailed => 'Try connecting again',
      BluetoothConnectionState.disconnected =>
        'Switch on the device, then tap Connect device',
    };
  }
}
