import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:myoscope/core/theme/app_theme.dart';
import 'package:myoscope/presentation/home/home_screen.dart';
import 'package:myoscope/presentation/home/home_view_model.dart';
import 'package:myoscope/services/audio/monitoring_session.dart';
import 'package:myoscope/services/inference/local_analysis_service.dart';
import 'package:myoscope/services/recording/audio_recorder.dart';

import 'fakes.dart';

void main() {
  late FakeBluetoothAudioService bluetooth;
  late FakeBackendApiService backend;
  late HomeViewModel vm;

  setUp(() {
    bluetooth = FakeBluetoothAudioService();
    backend = FakeBackendApiService();
    final recorder = InMemoryWavRecorder();
    vm = HomeViewModel(
      bluetooth: bluetooth,
      session: MonitoringSession(audio: bluetooth, recorder: recorder),
      localAnalysis: LocalAnalysisService(
        inference: FakeInferenceService(),
        readWavBytes: (_) async => recorder.lastWav!,
      ),
      backend: backend,
      player: FakeRecordingPlayer(),
      audioIsMock: true,
    );
  });

  tearDown(() => vm.dispose());

  Future<void> pumpScreen(WidgetTester tester, {bool raw = false}) async {
    await tester.binding.setSurfaceSize(const Size(400, 2400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.light(),
      home: HomeScreen(viewModel: vm, showRawModelOutput: raw),
    ));
    await tester.runAsync(vm.loadModel);
    await tester.pump();
  }

  testWidgets('shows every section and the mock notice', (tester) async {
    await pumpScreen(tester);
    expect(find.text('Mock mode'), findsOneWidget);
    expect(find.text('Device'), findsOneWidget);
    expect(find.text('Live monitoring'), findsOneWidget);
    expect(find.text('Recording'), findsOneWidget);
    expect(find.text('Local AI prediction'), findsOneWidget);
    expect(find.text('Backend AI analysis'), findsOneWidget);
    expect(find.text('Connect device'), findsOneWidget);
    expect(find.text('Unconfirmed model. Not a medical diagnosis.'),
        findsOneWidget);
  });

  testWidgets('connects through the device picker', (tester) async {
    await pumpScreen(tester);
    await tester.tap(find.text('Connect device'));
    await tester.pumpAndSettle();
    expect(find.text('Select device'), findsOneWidget);
    expect(find.text('Paired, not connected'), findsOneWidget);

    await tester.tap(find.text('Test stethoscope'));
    await tester.pumpAndSettle();
    expect(find.text('Connected'), findsOneWidget);
    expect(find.text('Start monitoring'), findsOneWidget);
  });

  testWidgets('session results: raw output hidden unless debug flag',
      (tester) async {
    await pumpScreen(tester);
    await tester.runAsync(() async {
      await vm.connectDevice();
      await vm.selectDevice(testDevice);
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await Future<void>.delayed(Duration.zero);
      await vm.stopMonitoring();
    });
    await tester.pump();

    expect(find.text('Saved'), findsOneWidget);
    expect(find.text('0:03'), findsWidgets);
    expect(find.text('Raw model output'), findsNothing);
    expect(find.textContaining('not shown until its meaning is confirmed'),
        findsOneWidget);
  });

  testWidgets('debug flag shows the raw output, labelled', (tester) async {
    await pumpScreen(tester, raw: true);
    await tester.runAsync(() async {
      await vm.connectDevice();
      await vm.selectDevice(testDevice);
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await Future<void>.delayed(Duration.zero);
      await vm.stopMonitoring();
    });
    await tester.pump();
    expect(find.text('Raw model output'), findsOneWidget);
    expect(find.text('0.4200'), findsOneWidget);
    expect(find.text('Debug only. Not a diagnosis'), findsOneWidget);
  });
}
