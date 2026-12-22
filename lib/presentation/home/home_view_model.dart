import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../core/config/app_config.dart';
import '../../models/analysis_result.dart';
import '../../models/app_error.dart';
import '../../models/bluetooth_connection_state.dart';
import '../../models/bluetooth_device_model.dart';
import '../../models/pcm_format.dart';
import '../../models/recording_info.dart';
import '../../models/session_status.dart';
import '../../services/audio/monitoring_session.dart';
import '../../services/backend/backend_api_service.dart';
import '../../services/bluetooth/bluetooth_audio_service.dart';
import '../../services/inference/local_analysis_service.dart';
import '../../services/inference/local_inference_service.dart';
import '../../services/playback/recording_player.dart';

enum PrimaryAction {
  connect,
  searching,
  connecting,
  startMonitoring,
  starting,
  stopMonitoring,
  stopping,
  analyzing,
}

/// Owns all screen state. Device, monitoring, recording, local AI and
/// backend each keep their own status and error, so one failing never
/// hides or overwrites another.
class HomeViewModel extends ChangeNotifier {
  HomeViewModel({
    required BluetoothAudioService bluetooth,
    required MonitoringSession session,
    required LocalAnalysisService localAnalysis,
    required BackendApiService backend,
    required this.player,
    this.audioIsMock = false,
    this.inferenceIsMock = false,
    this.backendIsMock = true,
    this.format = PcmFormat.legacyDefault,
    this.dataTimeout = const Duration(seconds: 1),
  })  : _bluetooth = bluetooth,
        _session = session,
        _localAnalysis = localAnalysis,
        _backend = backend {
    _subscriptions
      ..add(bluetooth.unexpectedDisconnects
          .listen((_) => _onUnexpectedDisconnect()))
      ..add(bluetooth.playbackStatus.listen(_onPlaybackStatus))
      ..add(session.events.listen(_onSessionEvent))
      ..add(backend.events.listen(_onBackendEvent));
  }

  final BluetoothAudioService _bluetooth;
  final MonitoringSession _session;
  final LocalAnalysisService _localAnalysis;
  final BackendApiService _backend;
  final RecordingPlayer player;
  final bool audioIsMock;
  final bool inferenceIsMock;
  final bool backendIsMock;
  final PcmFormat format;
  final Duration dataTimeout;

  final List<StreamSubscription<dynamic>> _subscriptions = [];
  Timer? _ticker;
  bool _disposed = false;

  // Device
  BluetoothConnectionState _connectionState =
      BluetoothConnectionState.disconnected;
  BluetoothDeviceModel? _device;
  List<BluetoothDeviceModel> _devices = const [];
  AppError? _deviceError;

  // Live monitoring
  MonitorState _monitorState = MonitorState.idle;
  PlaybackStatus _playback = PlaybackStatus.inactive;
  bool _muted = false;
  SessionStats _stats = const SessionStats();
  bool _receiving = false;
  AppError? _monitoringError;
  AppError? _playbackError;

  // Recording
  RecordingStatus _recordingStatus = RecordingStatus.none;
  RecordingInfo? _recording;
  AppError? _recordingError;

  // Local AI
  ModelStatus _modelStatus = ModelStatus.loading;
  LocalAnalysisStatus _localStatus = LocalAnalysisStatus.idle;
  LocalPrediction? _localPrediction;
  AppError? _localError;

  // Backend AI
  BackendAnalysisStatus _backendStatus = BackendAnalysisStatus.idle;
  AnalysisResult? _backendResult;
  AppError? _backendError;
  bool _uploadConsent = false;

  BluetoothConnectionState get connectionState => _connectionState;
  BluetoothDeviceModel? get device => _device;
  List<BluetoothDeviceModel> get devices => _devices;
  AppError? get deviceError => _deviceError;
  MonitorState get monitorState => _monitorState;
  PlaybackStatus get playback => _playback;
  bool get isMuted => _muted;
  bool get isReceivingData => _receiving;
  double get signalLevel => _receiving ? _stats.peakLevel : 0;
  Duration get monitoredDuration => format.durationOf(_stats.bytesReceived);
  AppError? get monitoringError => _monitoringError;
  AppError? get playbackError => _playbackError;
  RecordingStatus get recordingStatus => _recordingStatus;
  RecordingInfo? get recording => _recording;
  AppError? get recordingError => _recordingError;
  ModelStatus get modelStatus => _modelStatus;
  LocalAnalysisStatus get localStatus => _localStatus;
  LocalPrediction? get localPrediction => _localPrediction;
  AppError? get localError => _localError;
  BackendAnalysisStatus get backendStatus => _backendStatus;
  AnalysisResult? get backendResult => _backendResult;
  AppError? get backendError => _backendError;

  /// The recording exists but was not (completely) analysed by the server.
  bool get canRetryUpload =>
      _recording != null &&
      !isMonitoring &&
      !_analysisBusy &&
      switch (_backendStatus) {
        BackendAnalysisStatus.skipped => true,
        BackendAnalysisStatus.failed =>
          _backendError?.kind != AppErrorKind.recordingTooShort &&
              _backendError?.kind != AppErrorKind.recordingTooLong,
        _ => false,
      };

  bool get isConnected =>
      _connectionState == BluetoothConnectionState.connected;
  bool get isMonitoring => _monitorState == MonitorState.monitoring;

  bool get _analysisBusy =>
      _localStatus == LocalAnalysisStatus.running ||
      _backendStatus == BackendAnalysisStatus.uploading ||
      _recordingStatus == RecordingStatus.saving;

  bool get canStartMonitoring =>
      isConnected &&
      !_analysisBusy &&
      switch (_monitorState) {
        MonitorState.starting ||
        MonitorState.monitoring ||
        MonitorState.stopping =>
          false,
        _ => true,
      };

  PrimaryAction get primaryAction {
    switch (_connectionState) {
      case BluetoothConnectionState.scanning:
        return PrimaryAction.searching;
      case BluetoothConnectionState.connecting:
        return PrimaryAction.connecting;
      case BluetoothConnectionState.connected:
        return switch (_monitorState) {
          MonitorState.starting => PrimaryAction.starting,
          MonitorState.monitoring => PrimaryAction.stopMonitoring,
          MonitorState.stopping => PrimaryAction.stopping,
          _ => _analysisBusy
              ? PrimaryAction.analyzing
              : PrimaryAction.startMonitoring,
        };
      case BluetoothConnectionState.disconnected:
      case BluetoothConnectionState.bluetoothDisabled:
      case BluetoothConnectionState.permissionRequired:
      case BluetoothConnectionState.connectionFailed:
        return _analysisBusy || _monitorState == MonitorState.stopping
            ? PrimaryAction.analyzing
            : PrimaryAction.connect;
    }
  }

  // ------------------------------------------------------------ model

  Future<void> loadModel() async {
    _modelStatus = ModelStatus.loading;
    _notify();
    try {
      await _localAnalysis.inference.load();
      _modelStatus = ModelStatus.ready;
    } on LocalInferenceException catch (e) {
      _modelStatus = ModelStatus.unavailable;
      _localError = AppError(AppErrorKind.modelUnavailable, detail: e.message);
    }
    _notify();
  }

  // ---------------------------------------------------------- consent

  /// Whether the user agreed to recordings being sent to the server.
  Future<bool> checkUploadConsent() async {
    try {
      _uploadConsent = await _backend.hasConsent();
    } on Object {
      _uploadConsent = false; // unreadable storage: ask again
    }
    return _uploadConsent;
  }

  Future<void> giveUploadConsent({String name = ''}) async {
    try {
      await _backend.giveConsent(name: name);
    } on Object {
      // Stays without consent, so nothing is sent.
    }
    await checkUploadConsent();
  }

  // ----------------------------------------------------------- device

  /// Checks Bluetooth and permissions, then lists devices. Returns true when
  /// the device picker should be shown.
  Future<bool> connectDevice() async {
    if (isConnected ||
        _connectionState == BluetoothConnectionState.scanning ||
        _connectionState == BluetoothConnectionState.connecting) {
      return false;
    }
    _deviceError = null;

    var availability = await _bluetooth.checkAvailability();
    if (availability == BluetoothAvailability.permissionRequired) {
      final granted = await _bluetooth.requestPermissions();
      if (granted) availability = await _bluetooth.checkAvailability();
    }
    if (_disposed) return false;

    switch (availability) {
      case BluetoothAvailability.disabled:
        return _deviceFailure(BluetoothConnectionState.bluetoothDisabled,
            AppErrorKind.bluetoothDisabled);
      case BluetoothAvailability.unsupported:
        return _deviceFailure(BluetoothConnectionState.bluetoothDisabled,
            AppErrorKind.bluetoothUnsupported);
      case BluetoothAvailability.permissionRequired:
        return _deviceFailure(BluetoothConnectionState.permissionRequired,
            AppErrorKind.permissionDenied);
      case BluetoothAvailability.ready:
        break;
    }

    _connectionState = BluetoothConnectionState.scanning;
    _notify();
    try {
      _devices = await _bluetooth.listDevices();
    } on Object catch (e) {
      return _deviceFailure(BluetoothConnectionState.connectionFailed,
          AppErrorKind.connectionFailed, '$e');
    }
    if (_disposed) return false;
    _connectionState = BluetoothConnectionState.disconnected;
    if (_devices.isEmpty) {
      _deviceError = const AppError(AppErrorKind.deviceNotFound);
      _notify();
      return false;
    }
    _notify();
    return true;
  }

  bool _deviceFailure(BluetoothConnectionState state, AppErrorKind kind,
      [String? detail]) {
    _connectionState = state;
    _deviceError = AppError(kind, detail: detail);
    _notify();
    return false;
  }

  Future<void> selectDevice(BluetoothDeviceModel device) async {
    if (isConnected ||
        _connectionState == BluetoothConnectionState.connecting) {
      return;
    }
    if (!device.isAudioConnected) {
      _deviceFailure(BluetoothConnectionState.connectionFailed,
          AppErrorKind.deviceNotConnected);
      return;
    }
    _connectionState = BluetoothConnectionState.connecting;
    _device = device;
    _deviceError = null;
    _notify();
    try {
      await _bluetooth.connect(device);
    } on BluetoothAudioException catch (e) {
      if (_disposed) return;
      _device = null;
      _deviceFailure(
        BluetoothConnectionState.connectionFailed,
        e.kind == BluetoothAudioErrorKind.deviceNotConnected
            ? AppErrorKind.deviceNotConnected
            : AppErrorKind.connectionFailed,
        e.message,
      );
      return;
    }
    if (_disposed) return;
    _connectionState = BluetoothConnectionState.connected;
    if (_monitorState == MonitorState.idle) _monitorState = MonitorState.ready;
    _notify();
  }

  Future<void> disconnectDevice() async {
    if (!isConnected) return;
    if (isMonitoring) await stopMonitoring();
    try {
      await _bluetooth.disconnect();
    } on Object {
      // Treated as disconnected either way.
    }
    if (_disposed) return;
    _connectionState = BluetoothConnectionState.disconnected;
    _device = null;
    if (_monitorState != MonitorState.stopping) {
      _monitorState = MonitorState.idle;
    }
    _notify();
  }

  void _onUnexpectedDisconnect() {
    if (!isConnected) return;
    _connectionState = BluetoothConnectionState.disconnected;
    _device = null;
    _deviceError = const AppError(AppErrorKind.deviceDisconnected);
    if (isMonitoring) {
      unawaited(_handleInterruption(const AppError(
        AppErrorKind.streamInterrupted,
        detail: 'The stethoscope disconnected.',
      )));
    } else if (_monitorState != MonitorState.stopping &&
        _monitorState != MonitorState.starting) {
      _monitorState = MonitorState.idle;
    }
    _notify();
  }

  // -------------------------------------------------------- monitoring

  Future<void> startMonitoring() async {
    if (!canStartMonitoring) return;
    _monitorState = MonitorState.starting;
    _monitoringError = null;
    _playbackError = null;
    _stats = const SessionStats();
    _recording = null;
    _recordingError = null;
    _recordingStatus = RecordingStatus.none;
    _localPrediction = null;
    if (_modelStatus != ModelStatus.unavailable) _localError = null;
    _localStatus = LocalAnalysisStatus.idle;
    _backendResult = null;
    _backendError = null;
    _backendStatus = BackendAnalysisStatus.idle;
    _notify();
    await _backend.cancel();
    await player.unload();

    try {
      await _session.start(format);
    } on AppError catch (e) {
      if (_disposed) return;
      _monitorState = isConnected ? MonitorState.ready : MonitorState.idle;
      if (e.kind == AppErrorKind.recordingFailed) {
        _recordingStatus = RecordingStatus.failed;
        _recordingError = e;
      } else {
        _monitoringError = e;
      }
      _notify();
      return;
    }
    if (_disposed) return;
    if (!isConnected) {
      // The device dropped while audio was opening.
      await _session.abort();
      _monitorState = MonitorState.idle;
      _notify();
      return;
    }
    try {
      await _bluetooth.setPlaybackMuted(_muted);
    } on Object {
      _playbackError = const AppError(AppErrorKind.playbackFailed);
    }
    _monitorState = MonitorState.monitoring;
    _recordingStatus = RecordingStatus.recording;
    _localStatus = LocalAnalysisStatus.waiting;
    _backendStatus = BackendAnalysisStatus.waiting;
    _startTicker();
    _notify();
  }

  Future<void> stopMonitoring() async {
    if (!isMonitoring) return;
    await _finishSession(MonitorState.stopped);
  }

  /// Mutes live playback only; capture, recording and analysis continue.
  Future<void> toggleMute() async {
    _muted = !_muted;
    _notify();
    if (!isMonitoring) return;
    try {
      await _bluetooth.setPlaybackMuted(_muted);
    } on Object {
      _playbackError = const AppError(AppErrorKind.playbackFailed);
      _notify();
    }
  }

  Future<void> _handleInterruption(AppError error) async {
    if (!isMonitoring) return;
    _monitoringError = error;
    await _finishSession(MonitorState.interrupted);
  }

  /// Stops audio and keeps whatever was recorded.
  Future<void> _finishSession(MonitorState endState) async {
    _monitorState = MonitorState.stopping;
    _stopTicker();
    final recordingAlreadyFailed = _recordingStatus == RecordingStatus.failed;
    if (!recordingAlreadyFailed) _recordingStatus = RecordingStatus.saving;
    _notify();

    RecordingInfo? info;
    try {
      info = await _session.finish();
    } on AppError catch (e) {
      if (!recordingAlreadyFailed) _recordingError = e;
    }
    if (_disposed) return;
    _monitorState = endState;
    _playback = PlaybackStatus.inactive;

    if (info == null || recordingAlreadyFailed) {
      _recordingStatus = RecordingStatus.failed;
      _localStatus = LocalAnalysisStatus.skipped;
      _backendStatus = BackendAnalysisStatus.skipped;
      _notify();
      return;
    }
    _recording = info;
    _recordingStatus = RecordingStatus.saved;
    _notify();
    try {
      await player.load(info.path, info.duration);
    } on Object {
      // Replay is optional; the recording itself is fine.
    }
    await _analyze(info);
  }

  void _onSessionEvent(SessionEvent event) {
    switch (event) {
      case SessionStatsUpdated(:final stats):
        _stats = stats;
      case SessionRecordingFailed(:final error):
        _recordingStatus = RecordingStatus.failed;
        _recordingError = error;
        _notify();
      case SessionInterrupted(:final error):
        unawaited(_handleInterruption(error));
    }
  }

  void _onPlaybackStatus(PlaybackStatus status) {
    if (!isMonitoring && status != PlaybackStatus.inactive) return;
    _playback = status;
    if (status == PlaybackStatus.failed) {
      _playbackError = const AppError(AppErrorKind.playbackFailed);
    }
    _notify();
  }

  // ---------------------------------------------------------- analysis

  Future<void> _analyze(RecordingInfo info) async {
    LocalPrediction? prediction;
    if (_modelStatus == ModelStatus.ready) {
      _localStatus = LocalAnalysisStatus.running;
      _notify();
      try {
        prediction = await _localAnalysis.analyze(info);
        _localPrediction = prediction;
        _localStatus = LocalAnalysisStatus.completed;
      } on LocalInferenceException catch (e) {
        _localStatus = LocalAnalysisStatus.failed;
        _localError = AppError(
          switch (e.kind) {
            LocalInferenceErrorKind.modelUnavailable ||
            LocalInferenceErrorKind.invalidModel =>
              AppErrorKind.modelUnavailable,
            LocalInferenceErrorKind.invalidRecording ||
            LocalInferenceErrorKind.preprocessing =>
              AppErrorKind.preprocessingFailed,
            LocalInferenceErrorKind.inference =>
              AppErrorKind.localInferenceFailed,
          },
          detail: e.message,
        );
      } on Object catch (e) {
        // Anything unexpected is still only a local failure.
        _localStatus = LocalAnalysisStatus.failed;
        _localError = AppError(AppErrorKind.localInferenceFailed, detail: '$e');
      }
    } else {
      _localStatus = LocalAnalysisStatus.skipped;
    }
    if (_disposed) return;

    // The upload goes ahead whether or not the local prediction worked, and
    // whatever it said: the server and a doctor check every recording.
    await _upload(info, prediction);
  }

  /// Sends the last recording again, e.g. after a lost connection.
  Future<void> retryUpload() async {
    if (!canRetryUpload) return;
    await _upload(_recording!, _localPrediction);
  }

  Future<void> _upload(RecordingInfo info, LocalPrediction? prediction) async {
    _backendError = null;
    if (info.duration < AppConfig.minUploadDuration ||
        info.duration > AppConfig.maxUploadDuration) {
      _backendStatus = BackendAnalysisStatus.failed;
      _backendError = AppError(info.duration < AppConfig.minUploadDuration
          ? AppErrorKind.recordingTooShort
          : AppErrorKind.recordingTooLong);
      _notify();
      return;
    }
    _backendStatus = BackendAnalysisStatus.uploading;
    _notify();
    if (!await checkUploadConsent()) {
      _backendStatus = BackendAnalysisStatus.skipped;
      _notify();
      return;
    }
    try {
      await _backend.submitRecording(RecordingSubmission(
        recording: info,
        localPrediction: prediction,
        deviceName: _device?.name,
      ));
      if (_backendStatus == BackendAnalysisStatus.uploading) {
        _backendStatus = BackendAnalysisStatus.processing;
      }
    } on BackendException catch (e) {
      _backendStatus = BackendAnalysisStatus.failed;
      _backendError = AppError(
        switch (e.kind) {
          BackendErrorKind.networkUnavailable =>
            AppErrorKind.networkUnavailable,
          BackendErrorKind.invalidResponse =>
            AppErrorKind.invalidBackendResponse,
          BackendErrorKind.serverUnavailable => AppErrorKind.serverUnavailable,
          BackendErrorKind.rejected ||
          BackendErrorKind.consentRequired ||
          BackendErrorKind.timeout =>
            AppErrorKind.uploadFailed,
        },
        detail: e.message,
      );
    } on Object catch (e) {
      _backendStatus = BackendAnalysisStatus.failed;
      _backendError = AppError(AppErrorKind.uploadFailed, detail: '$e');
    }
    _notify();
  }

  void _onBackendEvent(BackendEvent event) {
    // Ignore late or repeated updates that don't belong to a live upload.
    if (_backendStatus != BackendAnalysisStatus.uploading &&
        _backendStatus != BackendAnalysisStatus.processing) {
      return;
    }
    switch (event) {
      case BackendProcessing():
        _backendStatus = BackendAnalysisStatus.processing;
      case BackendResultReceived(:final result):
        _backendResult = result;
        _backendStatus = BackendAnalysisStatus.completed;
      case BackendAnalysisError(:final message):
        _backendStatus = BackendAnalysisStatus.failed;
        _backendError =
            AppError(AppErrorKind.backendAnalysisFailed, detail: message);
      case BackendStillPending():
        _backendStatus = BackendAnalysisStatus.failed;
        _backendError = const AppError(AppErrorKind.analysisDelayed);
    }
    _notify();
  }

  // -------------------------------------------------------------- misc

  void dismissDeviceError() {
    _deviceError = null;
    _notify();
  }

  void _startTicker() {
    _ticker?.cancel();
    _ticker = Timer.periodic(const Duration(milliseconds: 250), (_) {
      final last = _stats.lastChunkAt;
      _receiving = isMonitoring &&
          last != null &&
          DateTime.now().difference(last) < dataTimeout;
      _notify();
    });
  }

  void _stopTicker() {
    _ticker?.cancel();
    _ticker = null;
    _receiving = false;
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _ticker?.cancel();
    for (final sub in _subscriptions) {
      unawaited(sub.cancel());
    }
    super.dispose();
  }
}
