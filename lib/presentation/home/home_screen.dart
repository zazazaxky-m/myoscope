import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_theme.dart';
import '../../models/bluetooth_connection_state.dart';
import '../widgets/notice_banner.dart';
import 'home_view_model.dart';
import 'status_presentation.dart';
import 'widgets/analysis_status_card.dart';
import 'widgets/device_connection_card.dart';
import 'widgets/device_picker_sheet.dart';
import 'widgets/primary_action_bar.dart';
import 'widgets/streaming_status_card.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.viewModel});

  final HomeViewModel viewModel;

  Future<void> _connect(BuildContext context) async {
    final scanStarted = await viewModel.connectDevice();
    if (!context.mounted || !scanStarted) return;
    await showModalBottomSheet<void>(
      context: context,
      builder: (_) => DevicePickerSheet(viewModel: viewModel),
    );
    // Closing the sheet without choosing a device ends the scan.
    await viewModel.cancelScan();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) {
        final vm = viewModel;
        final error = vm.error;
        return Scaffold(
          appBar: AppBar(
            title: const Text('Myoscope'),
            actions: [
              _BluetoothIndicator(state: vm.connectionState),
              const SizedBox(width: AppSpacing.lg),
            ],
          ),
          body: ListView(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.sm,
              AppSpacing.lg,
              AppSpacing.xl,
            ),
            children: [
              if (vm.isMockMode) ...[
                const NoticeBanner(
                  icon: Icons.science_outlined,
                  title: 'Mock mode',
                  message: 'Simulated device and analysis service. Nothing '
                      'shown here is a real measurement or analysis.',
                  tone: StatusTone.pending,
                ),
                const SizedBox(height: AppSpacing.lg),
              ],
              if (error != null) ...[
                NoticeBanner.error(error, onDismiss: vm.dismissError),
                const SizedBox(height: AppSpacing.lg),
              ],
              DeviceConnectionCard(
                state: vm.connectionState,
                device: vm.device,
                onDisconnect: vm.disconnectDevice,
              ),
              const SizedBox(height: AppSpacing.lg),
              StreamingStatusCard(
                state: vm.streamState,
                stats: vm.stats,
                receivingData: vm.isReceivingData,
              ),
              const SizedBox(height: AppSpacing.lg),
              AnalysisStatusCard(
                status: vm.analysisStatus,
                failedDuring: vm.failedDuring,
                result: vm.result,
              ),
            ],
          ),
          bottomNavigationBar: PrimaryActionBar(
            action: vm.primaryAction,
            onConnect: () => _connect(context),
            onStart: vm.startStreaming,
            onStop: vm.stopStreaming,
          ),
        );
      },
    );
  }
}

class _BluetoothIndicator extends StatelessWidget {
  const _BluetoothIndicator({required this.state});

  final BluetoothConnectionState state;

  @override
  Widget build(BuildContext context) {
    final icon = switch (state) {
      BluetoothConnectionState.connected => Icons.bluetooth_connected,
      BluetoothConnectionState.scanning ||
      BluetoothConnectionState.connecting =>
        Icons.bluetooth_searching,
      BluetoothConnectionState.bluetoothDisabled => Icons.bluetooth_disabled,
      _ => Icons.bluetooth,
    };
    return Semantics(
      label: 'Bluetooth: ${state.label}',
      excludeSemantics: true,
      child: Icon(icon, size: 24, color: state.tone.foreground),
    );
  }
}
