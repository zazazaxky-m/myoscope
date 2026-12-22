import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:myoscope/core/theme/app_theme.dart';
import 'package:myoscope/presentation/home/home_screen.dart';
import 'package:myoscope/models/analysis_result.dart';
import 'package:myoscope/models/session_status.dart';
import 'package:myoscope/presentation/home/home_view_model.dart';
import 'package:myoscope/presentation/home/widgets/backend_analysis_card.dart';
import 'package:myoscope/services/audio/monitoring_session.dart';
import 'package:myoscope/services/inference/local_analysis_service.dart';
import 'package:myoscope/services/recording/audio_recorder.dart';

import 'fakes.dart';

void main() {
  late FakeBluetoothAudioService bluetooth;
  late FakeBackendApiService backend;
  late FakeInferenceService inference;
  late HomeViewModel vm;

  HomeViewModel newViewModel() {
    final recorder = InMemoryWavRecorder();
    return HomeViewModel(
      bluetooth: bluetooth,
      session: MonitoringSession(audio: bluetooth, recorder: recorder),
      localAnalysis: LocalAnalysisService(
        inference: inference,
        readWavBytes: (_) async => recorder.lastWav!,
      ),
      backend: backend,
      player: FakeRecordingPlayer(),
      audioIsMock: true,
    );
  }

  setUp(() {
    bluetooth = FakeBluetoothAudioService();
    backend = FakeBackendApiService();
    inference = FakeInferenceService();
    vm = newViewModel();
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
    expect(find.textContaining('bukan diagnosis medis'), findsOneWidget);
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

  Future<void> recordSession(WidgetTester tester) async {
    await tester.runAsync(() async {
      await vm.connectDevice();
      await vm.selectDevice(testDevice);
      await vm.startMonitoring();
      bluetooth.emitSeconds(3.2);
      await Future<void>.delayed(Duration.zero);
      await vm.stopMonitoring();
    });
    await tester.pump();
  }

  testWidgets('session results: raw output hidden unless debug flag',
      (tester) async {
    await pumpScreen(tester);
    await recordSession(tester);

    expect(find.text('Saved'), findsOneWidget);
    expect(find.text('0:03'), findsWidgets);
    expect(find.textContaining('Raw model output'), findsNothing);
    expect(find.text('Tidak terindikasi MI'), findsOneWidget);
  });

  testWidgets('debug flag shows the raw output, labelled', (tester) async {
    await pumpScreen(tester, raw: true);
    await recordSession(tester);
    expect(find.text('Raw model output (debug)'), findsOneWidget);
    expect(find.text('0.4200'), findsOneWidget);
  });

  testWidgets('phone and server results are shown separately', (tester) async {
    inference.output = 0.8;
    await pumpScreen(tester);
    await recordSession(tester);
    expect(find.text('Terindikasi MI'), findsOneWidget);

    for (final (code, text) in [
      ('normal', 'Normal'),
      ('abnormal', 'Tidak normal'),
      ('poor_quality', 'Tidak terdeteksi'),
      ('stemi', 'stemi'),
    ]) {
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(
          body: BackendAnalysisCard(
            status: BackendAnalysisStatus.completed,
            result: AnalysisResult(
              labelCode: code,
              probabilities: const {'other': 0.125},
              receivedAt: DateTime(2026),
              isMock: false,
            ),
            isMock: false,
          ),
        ),
      ));
      expect(find.text(text), findsOneWidget);
      expect(find.text('12.5%'), findsOneWidget);
    }
  });

  testWidgets('asks consent before the first monitoring', (tester) async {
    backend.consent = false;
    await pumpScreen(tester);
    await tester.runAsync(() async {
      await vm.connectDevice();
      await vm.selectDevice(testDevice);
    });
    await tester.pump();
    await tester.tap(find.text('Start monitoring'));
    await tester.pumpAndSettle();
    expect(find.text('Kirim rekaman ke server?'), findsOneWidget);

    // Agreeing needs the tick box.
    await tester.tap(find.text('Setuju'));
    await tester.pumpAndSettle();
    expect(backend.consentNames, isEmpty);
    await tester.enterText(find.byType(TextField), 'UJI');
    await tester.tap(find.byType(Checkbox));
    await tester.pump();
    await tester.tap(find.text('Setuju'));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    expect(backend.consentNames, ['UJI']);
    expect(vm.isMonitoring, isTrue);
    vm.dispose(); // stops the ticker
    vm = newViewModel();
  });

  testWidgets('declining still monitors, without consent', (tester) async {
    backend.consent = false;
    await pumpScreen(tester);
    await tester.runAsync(() async {
      await vm.connectDevice();
      await vm.selectDevice(testDevice);
    });
    await tester.pump();
    await tester.tap(find.text('Start monitoring'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Jangan kirim'));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    expect(backend.consentNames, isEmpty);
    expect(vm.isMonitoring, isTrue);
    vm.dispose(); // stops the ticker
    vm = newViewModel();
  });
}
