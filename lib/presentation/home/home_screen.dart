import 'package:material_ui/material_ui.dart';

import '../../core/config/app_config.dart';
import '../../core/theme/app_theme.dart';
import '../../models/bluetooth_connection_state.dart';
import '../../models/session_status.dart';
import '../widgets/notice_banner.dart';
import 'home_view_model.dart';
import 'status_presentation.dart';
import 'widgets/backend_analysis_card.dart';
import 'widgets/consent_sheet.dart';
import 'widgets/device_connection_card.dart';
import 'widgets/device_picker_sheet.dart';
import 'widgets/live_monitoring_card.dart';
import 'widgets/local_prediction_card.dart';
import 'widgets/primary_action_bar.dart';
import 'widgets/recording_card.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({
    super.key,
    required this.viewModel,
    this.showRawModelOutput = AppConfig.showRawModelOutput,
  });

  final HomeViewModel viewModel;
  final bool showRawModelOutput;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  HomeViewModel get viewModel => widget.viewModel;

  /// Asked once per app start before monitoring; the backend card offers it
  /// again.
  bool _consentAsked = false;

  Future<void> _askConsent() async {
    if (await viewModel.checkUploadConsent() || !mounted) return;
    _consentAsked = true;
    final name = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const ConsentSheet(),
    );
    if (name != null) await viewModel.giveUploadConsent(name: name);
  }

  Future<void> _start() async {
    if (!_consentAsked) await _askConsent();
    await viewModel.startMonitoring();
  }

  Future<void> _sendRecording() async {
    await _askConsent();
    if (await viewModel.checkUploadConsent()) await viewModel.retryUpload();
  }

  Future<void> _connect(BuildContext context) async {
    final showPicker = await viewModel.connectDevice();
    if (!context.mounted || !showPicker) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => DevicePickerSheet(
        devices: viewModel.devices,
        onSelect: viewModel.selectDevice,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) {
        final vm = viewModel;
        final mockParts = [
          if (vm.audioIsMock) 'device',
          if (vm.inferenceIsMock) 'on-device model',
          if (vm.backendIsMock) 'analysis server',
        ];
        final sessionBusy = switch (vm.monitorState) {
          MonitorState.starting ||
          MonitorState.monitoring ||
          MonitorState.stopping =>
            true,
          _ => false,
        };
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
              if (mockParts.isNotEmpty) ...[
                NoticeBanner(
                  icon: Icons.science_outlined,
                  title: 'Mock mode',
                  message: 'Simulated ${mockParts.join(', ')}. Nothing marked '
                      'simulated is a real measurement or analysis.',
                  tone: StatusTone.pending,
                ),
                const SizedBox(height: AppSpacing.lg),
              ],
              DeviceConnectionCard(
                state: vm.connectionState,
                device: vm.device,
                error: vm.deviceError,
                onDisconnect: vm.disconnectDevice,
                onDismissError: vm.dismissDeviceError,
                disconnectEnabled: !sessionBusy,
              ),
              const SizedBox(height: AppSpacing.lg),
              LiveMonitoringCard(
                state: vm.monitorState,
                elapsed: vm.monitoredDuration,
                playback: vm.playback,
                muted: vm.isMuted,
                level: vm.signalLevel,
                receivingData: vm.isReceivingData,
                onToggleMute: vm.toggleMute,
                error: vm.monitoringError,
                playbackError: vm.playbackError,
              ),
              const SizedBox(height: AppSpacing.lg),
              RecordingCard(
                status: vm.recordingStatus,
                recording: vm.recording,
                liveDuration: vm.monitoredDuration,
                player: vm.player,
                replayEnabled: !sessionBusy,
                error: vm.recordingError,
              ),
              const SizedBox(height: AppSpacing.lg),
              LocalPredictionCard(
                modelStatus: vm.modelStatus,
                status: vm.localStatus,
                prediction: vm.localPrediction,
                showRawOutput: widget.showRawModelOutput,
                error: vm.localError,
              ),
              const SizedBox(height: AppSpacing.lg),
              BackendAnalysisCard(
                status: vm.backendStatus,
                result: vm.backendResult,
                isMock: vm.backendIsMock,
                error: vm.backendError,
                onRetry: vm.canRetryUpload ? _sendRecording : null,
              ),
            ],
          ),
          bottomNavigationBar: PrimaryActionBar(
            action: vm.primaryAction,
            onConnect: () => _connect(context),
            onStart: _start,
            onStop: vm.stopMonitoring,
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
