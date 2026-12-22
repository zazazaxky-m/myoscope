import 'dart:io';

import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

import '../services/audio/monitoring_session.dart';
import '../services/backend/account_store.dart';
import '../services/backend/backend_api_service.dart';
import '../services/backend/http_backend_api_service.dart';
import '../services/backend/mock_backend_api_service.dart';
import '../services/bluetooth/bluetooth_audio_service.dart';
import '../services/bluetooth/mock_bluetooth_audio_service.dart';
import '../services/bluetooth/platform_bluetooth_audio_service.dart';
import '../services/inference/litert_inference_service.dart';
import '../services/inference/local_analysis_service.dart';
import '../services/inference/local_inference_service.dart';
import '../services/playback/android_recording_player.dart';
import '../services/playback/recording_player.dart';
import '../services/recording/audio_recorder.dart';
import 'config/app_config.dart';

/// Composition root: the one place that decides mock vs production services.
class AppServices {
  AppServices({
    required this.bluetooth,
    required this.session,
    required this.localAnalysis,
    required this.backend,
    required this.player,
    required this.audioIsMock,
    required this.inferenceIsMock,
    required this.backendIsMock,
  });

  factory AppServices.create({required bool useMocks}) {
    if (useMocks) {
      final bluetooth = MockBluetoothAudioService();
      final recorder = InMemoryWavRecorder();
      return AppServices(
        bluetooth: bluetooth,
        session: MonitoringSession(audio: bluetooth, recorder: recorder),
        localAnalysis: LocalAnalysisService(
          inference: MockLocalInferenceService(),
          stdMode: AppConfig.featureStdMode,
          readWavBytes: (_) async => recorder.lastWav!,
        ),
        backend: MockBackendApiService(),
        player: SimulatedRecordingPlayer(),
        audioIsMock: true,
        inferenceIsMock: true,
        backendIsMock: true,
      );
    }

    final bluetooth = PlatformBluetoothAudioService();
    return AppServices(
      bluetooth: bluetooth,
      session: MonitoringSession(
        audio: bluetooth,
        recorder: WavFileRecorder(newFile: _newRecordingFile),
      ),
      localAnalysis: LocalAnalysisService(
        inference: LiteRtInferenceService(
          loadModelBytes: () async =>
              (await rootBundle.load(AppConfig.modelAsset))
                  .buffer
                  .asUint8List(),
        ),
        stdMode: AppConfig.featureStdMode,
      ),
      backend: AppConfig.mockBackend
          ? MockBackendApiService()
          : HttpBackendApiService(
              baseUrl: AppConfig.apiBaseUrl,
              accounts: const SecureAccountStore(),
            ),
      // Android: native player that targets the phone speaker, because
      // media would otherwise follow the Bluetooth earbuds.
      player: Platform.isAndroid
          ? AndroidRecordingPlayer()
          : JustAudioRecordingPlayer(),
      audioIsMock: false,
      inferenceIsMock: false,
      backendIsMock: AppConfig.mockBackend,
    );
  }

  final BluetoothAudioService bluetooth;
  final MonitoringSession session;
  final LocalAnalysisService localAnalysis;
  final BackendApiService backend;
  final RecordingPlayer player;
  final bool audioIsMock;
  final bool inferenceIsMock;
  final bool backendIsMock;

  /// Only the latest recording is kept (needed for upload and replay); older
  /// ones are deleted, so no recording history builds up on the phone.
  static Future<File> _newRecordingFile() async {
    final base = await getApplicationDocumentsDirectory();
    final dir = Directory('${base.path}/recordings');
    if (await dir.exists()) {
      await for (final old in dir.list()) {
        if (old is File && old.path.endsWith('.wav')) await old.delete();
      }
    } else {
      await dir.create(recursive: true);
    }
    final stamp =
        DateTime.now().toIso8601String().replaceAll(RegExp('[:.]'), '-');
    return File('${dir.path}/recording_$stamp.wav');
  }

  Future<void> dispose() async {
    await session.dispose();
    await bluetooth.dispose();
    await backend.dispose();
    await localAnalysis.inference.dispose();
    await player.dispose();
  }
}
