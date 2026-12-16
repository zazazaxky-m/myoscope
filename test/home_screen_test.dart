import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:myoscope/core/theme/app_theme.dart';
import 'package:myoscope/presentation/home/home_screen.dart';
import 'package:myoscope/presentation/home/home_view_model.dart';
import 'package:myoscope/services/audio/audio_stream_service.dart';
import 'package:myoscope/services/audio/mock_packet_codec.dart';

import 'fakes.dart';

void main() {
  late FakeBluetoothService bluetooth;
  late FakeBackendApiService backend;
  late AudioStreamService pipeline;
  late HomeViewModel vm;

  setUp(() {
    bluetooth = FakeBluetoothService();
    backend = FakeBackendApiService();
    pipeline = AudioStreamService(
      bluetooth: bluetooth,
      backend: backend,
      decoder: MockPacketCodec(),
    );
    vm = HomeViewModel(
      bluetooth: bluetooth,
      backend: backend,
      pipeline: pipeline,
      isMockMode: true,
    );
  });

  tearDown(() => vm.dispose());

  Future<void> pumpScreen(WidgetTester tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.light(),
      home: HomeScreen(viewModel: vm),
    ));
  }

  testWidgets('shows the initial state and mock notice', (tester) async {
    await pumpScreen(tester);

    expect(find.text('Myoscope'), findsOneWidget);
    expect(find.text('Mock mode'), findsOneWidget);
    expect(find.text('No device connected'), findsOneWidget);
    expect(find.text('Connect device'), findsOneWidget);
    expect(find.text('No data received'), findsOneWidget);
  });

  testWidgets('connects through the device picker', (tester) async {
    await pumpScreen(tester);

    await tester.tap(find.text('Connect device'));
    await tester.pumpAndSettle();
    expect(find.text('Select device'), findsOneWidget);
    expect(find.text('Test device'), findsOneWidget);

    await tester.tap(find.text('Test device'));
    await tester.pumpAndSettle();

    expect(find.text('Connected'), findsOneWidget);
    expect(find.text('Disconnect'), findsOneWidget);
    expect(find.text('Start streaming'), findsOneWidget);
  });

  testWidgets('primary action meets the minimum touch target', (tester) async {
    await pumpScreen(tester);

    final size = tester.getSize(find.byType(FilledButton));
    expect(size.height, greaterThanOrEqualTo(kMinTouchTarget));
  });
}
