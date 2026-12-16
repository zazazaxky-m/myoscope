import '../services/audio/audio_stream_service.dart';
import '../services/audio/mock_packet_codec.dart';
import '../services/backend/backend_api_service.dart';
import '../services/backend/mock_backend_api_service.dart';
import '../services/bluetooth/bluetooth_service.dart';
import '../services/bluetooth/mock_bluetooth_service.dart';

/// Composition root: the one place that decides mock vs production services.
class AppServices {
  AppServices({
    required this.bluetooth,
    required this.backend,
    required this.pipeline,
    required this.isMock,
  });

  factory AppServices.create({required bool useMocks}) {
    if (!useMocks) {
      throw UnsupportedError(
        'Production Bluetooth and backend integrations are not implemented '
        'yet. Run in mock mode, or see docs/INTEGRATION_SPECS.md.',
      );
    }
    final bluetooth = MockBluetoothService();
    final backend = MockBackendApiService();
    return AppServices(
      bluetooth: bluetooth,
      backend: backend,
      pipeline: AudioStreamService(
        bluetooth: bluetooth,
        backend: backend,
        decoder: MockPacketCodec(),
      ),
      isMock: true,
    );
  }

  final BluetoothService bluetooth;
  final BackendApiService backend;
  final AudioStreamService pipeline;
  final bool isMock;

  Future<void> dispose() async {
    await pipeline.dispose();
    await bluetooth.dispose();
    await backend.dispose();
  }
}
