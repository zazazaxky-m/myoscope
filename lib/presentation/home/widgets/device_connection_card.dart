import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../models/app_error.dart';
import '../../../models/bluetooth_connection_state.dart';
import '../../../models/bluetooth_device_model.dart';
import '../../widgets/notice_banner.dart';
import '../../widgets/section_card.dart';
import '../../widgets/status_pill.dart';
import '../status_presentation.dart';

class DeviceConnectionCard extends StatelessWidget {
  const DeviceConnectionCard({
    super.key,
    required this.state,
    required this.device,
    required this.error,
    required this.onDisconnect,
    required this.onDismissError,
    this.disconnectEnabled = true,
  });

  final BluetoothConnectionState state;
  final BluetoothDeviceModel? device;
  final AppError? error;
  final VoidCallback onDisconnect;
  final VoidCallback onDismissError;
  final bool disconnectEnabled;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final connected = state == BluetoothConnectionState.connected;
    final name = device?.name ?? 'No device connected';
    final err = error;

    return SectionCard(
      title: 'Device',
      icon: Icons.sensors,
      trailing: StatusPill(label: state.label, tone: state.tone),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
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
                  onPressed: disconnectEnabled ? onDisconnect : null,
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.textPrimary,
                  ),
                  child: const Text('Disconnect'),
                ),
              ],
            ],
          ),
          if (err != null) ...[
            const SizedBox(height: AppSpacing.lg),
            NoticeBanner.error(err, onDismiss: onDismissError),
          ],
        ],
      ),
    );
  }

  static String _hint(BluetoothConnectionState state, BluetoothDeviceModel? d) {
    return switch (state) {
      BluetoothConnectionState.connected => d?.isMock == true
          ? 'Simulated device (mock mode)'
          : 'Bluetooth headset audio',
      BluetoothConnectionState.connecting => 'Opening the device audio link',
      BluetoothConnectionState.scanning => 'Checking paired devices',
      BluetoothConnectionState.bluetoothDisabled =>
        'Turn on Bluetooth to continue',
      BluetoothConnectionState.permissionRequired =>
        'Bluetooth and microphone access are required',
      BluetoothConnectionState.connectionFailed => 'Try connecting again',
      BluetoothConnectionState.disconnected =>
        'Pair and switch on the stethoscope, then tap Connect device',
    };
  }
}
