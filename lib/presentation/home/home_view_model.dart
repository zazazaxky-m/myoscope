import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../models/analysis_result.dart';
import '../../models/analysis_status.dart';
import '../../models/app_error.dart';
import '../../models/audio_stream_state.dart';
import '../../models/bluetooth_connection_state.dart';
import '../../models/bluetooth_device_model.dart';
import '../../models/pipeline_stats.dart';
import '../../services/audio/audio_stream_service.dart';
import '../../services/backend/backend_api_service.dart';
import '../../services/bluetooth/bluetooth_service.dart';

/// The single next step offered by the main action button.
enum PrimaryAction {
  connect,
  searching,
  connecting,
  startStreaming,
  startingStream,
  stopStreaming,
  analysisInProgress,
}

/// Owns all screen state. Every transition happens here, so the connection,
/// streaming and analysis states cannot contradict each other.
class HomeViewModel extends ChangeNotifier {
  HomeViewModel({
    required BluetoothService bluetooth,
    required BackendApiService backend,
    required AudioStreamService pipeline,
    required this.isMockMode,
    this.dataTimeout = const Duration(seconds: 1),
  })  : _bluetooth = bluetooth,
        _pipeline = pipeline {
    _subscriptions
      ..add(bluetooth.unexpectedDisconnects
          .listen((_) => _onUnexpectedDisconnect()))
      ..add(pipeline.events.listen(_onPipelineEvent))
      ..add(backend.events.listen(_onBackendEvent));
  }

  final BluetoothService _bluetooth;
  final AudioStreamService _pipeline;
  final bool isMockMode;

  /// How long without packets before "receiving data" turns off.
  final Duration dataTimeout;

  final List<StreamSubscription<dynamic>> _subscriptions = [];
  StreamSubscription<BluetoothDeviceModel>? _scanSub;
  Timer? _ticker;
  bool _disposed = false;
  bool _statsDirty = false;

  BluetoothConnectionState _connectionState =
      BluetoothConnectionState.disconnected;
  BluetoothDeviceModel? _device;
  final List<BluetoothDeviceModel> _discovered = [];
  AudioStreamState _streamState = AudioStreamState.idle;
  AnalysisStatus _analysisStatus = AnalysisStatus.notConnected;
  AnalysisStatus? _failedDuring;
  AnalysisResult? _result;
  PipelineStats _stats = const PipelineStats();
  bool _receivingData = false;
  bool _startingSession = false;
  bool _backendReportedAnalyzing = false;
  AppError? _error;

  BluetoothConnectionState get connectionState => _connectionState;
  BluetoothDeviceModel? get device => _device;
  List<BluetoothDeviceModel> get discoveredDevices =>
      List.unmodifiable(_discovered);
  AudioStreamState get streamState => _streamState;
  AnalysisStatus get analysisStatus => _analysisStatus;

  /// The status that was in progress when the session failed.
  AnalysisStatus? get failedDuring => _failedDuring;
  AnalysisResult? get result => _result;
  PipelineStats get stats => _stats;
  bool get isReceivingData => _receivingData;
  AppError? get error => _error;

  bool get isConnected =>
      _connectionState == BluetoothConnectionState.connected;
  bool get isScanning => _connectionState == BluetoothConnectionState.scanning;

  bool get canStartStreaming =>
      isConnected &&
      _streamState != AudioStreamState.streaming &&
      !_startingSession &&
      !_analysisStatus.isInProgress;

  PrimaryAction get primaryAction {
    switch (_connectionState) {
      case BluetoothConnectionState.scanning:
        return PrimaryAction.searching;
      case BluetoothConnectionState.connecting:
        return PrimaryAction.connecting;
      case BluetoothConnectionState.disconnected:
      case BluetoothConnectionState.bluetoothDisabled:
      case BluetoothConnectionState.permissionRequired:
      case BluetoothConnectionState.connectionFailed:
        return PrimaryAction.connect;
      case BluetoothConnectionState.connected:
        if (_startingSession) return PrimaryAction.startingStream;
        if (_streamState == AudioStreamState.streaming) {
          return PrimaryAction.stopStreaming;
        }
        if (_analysisStatus.isInProgress) {
          return PrimaryAction.analysisInProgress;
        }
        return PrimaryAction.startStreaming;
    }
  }

  // ---------------------------------------------------------------- device

  /// Checks Bluetooth, asks for permission if needed, then scans.
  /// Returns true if a scan was started.
  Future<bool> connectDevice() async {
    if (isScanning ||
        isConnected ||
        _connectionState == BluetoothConnectionState.connecting) {
      return false;
    }
    _error = null;

    var availability = await _bluetooth.checkAvailability();
    if (availability == BluetoothAvailability.permissionRequired) {
      final granted = await _bluetooth.requestPermission();
      if (granted) availability = await _bluetooth.checkAvailability();
    }
    if (_disposed) return false;

    switch (availability) {
      case BluetoothAvailability.disabled:
        _connectionState = BluetoothConnectionState.bluetoothDisabled;
        _error = const AppError(AppErrorKind.bluetoothDisabled);
        _notify();
        return false;
      case BluetoothAvailability.permissionRequired:
        _connectionState = BluetoothConnectionState.permissionRequired;
        _error = const AppError(AppErrorKind.permissionDenied);
        _notify();
        return false;
      case BluetoothAvailability.ready:
        _startScan();
        return true;
    }
  }

  void _startScan() {
    _discovered.clear();
    _connectionState = BluetoothConnectionState.scanning;
    _scanSub = _bluetooth.scan().listen(
      (device) {
        if (!_discovered.contains(device)) {
          _discovered.add(device);
          _notify();
        }
      },
      onError: (Object _) => _endScan(failed: true),
      onDone: _endScan,
    );
    _notify();
  }

  void _endScan({bool failed = false}) {
    final sub = _scanSub;
    _scanSub = null;
    unawaited(sub?.cancel());
    if (!isScanning) return;
    _connectionState = failed
        ? BluetoothConnectionState.connectionFailed
        : BluetoothConnectionState.disconnected;
    if (failed) {
      _error = const AppError(AppErrorKind.connectionFailed);
    } else if (_discovered.isEmpty) {
      _error = const AppError(AppErrorKind.deviceNotFound);
    }
    _notify();
  }

  Future<void> cancelScan() async {
    if (!isScanning) return;
    final sub = _scanSub;
    _scanSub = null;
    _connectionState = BluetoothConnectionState.disconnected;
    _notify();
    await sub?.cancel();
  }

  Future<void> selectDevice(BluetoothDeviceModel device) async {
    if (isConnected ||
        _connectionState == BluetoothConnectionState.connecting) {
      return;
    }
    // Switch state before any await so a concurrent cancelScan() is a no-op.
    final sub = _scanSub;
    _scanSub = null;
    _connectionState = BluetoothConnectionState.connecting;
    _device = device;
    _error = null;
    _notify();
    await sub?.cancel();

    try {
      await _bluetooth.connect(device);
    } on Object {
      if (_disposed) return;
      _connectionState = BluetoothConnectionState.connectionFailed;
      _device = null;
      _error = const AppError(AppErrorKind.connectionFailed);
      _notify();
      return;
    }
    if (_disposed) return;
    _connectionState = BluetoothConnectionState.connected;
    _streamState = AudioStreamState.ready;
    _notify();
  }

  Future<void> disconnectDevice() async {
    if (!isConnected) return;
    if (_streamState == AudioStreamState.streaming) await stopStreaming();
    try {
      await _bluetooth.disconnect();
    } on Object {
      // The link is treated as gone either way.
    }
    if (_disposed) return;
    _connectionState = BluetoothConnectionState.disconnected;
    _device = null;
    _streamState = AudioStreamState.idle;
    _receivingData = false;
    _notify();
  }

  void _onUnexpectedDisconnect() {
    if (!isConnected) return;
    _connectionState = BluetoothConnectionState.disconnected;
    _device = null;
    if (_streamState == AudioStreamState.streaming) {
      unawaited(_pipeline.abort());
      _stopTicker();
      _streamState = AudioStreamState.interrupted;
      _markFailed(const AppError(
        AppErrorKind.streamInterrupted,
        detail: 'The device disconnected during streaming.',
      ));
    } else {
      if (_streamState != AudioStreamState.interrupted) {
        _streamState = AudioStreamState.idle;
      }
      _error = const AppError(AppErrorKind.deviceDisconnected);
    }
    _notify();
  }

  // ------------------------------------------------------------- streaming

  Future<void> startStreaming() async {
    if (!canStartStreaming) return;
    _startingSession = true;
    _error = null;
    _result = null;
    _failedDuring = null;
    _backendReportedAnalyzing = false;
    _stats = const PipelineStats();
    _analysisStatus = AnalysisStatus.notConnected;
    _notify();

    try {
      await _pipeline.start();
    } on AppError catch (e) {
      _startingSession = false;
      _error = e;
      _notify();
      return;
    }
    _startingSession = false;
    if (_disposed) return;
    if (!isConnected) {
      // The device dropped while the session was opening.
      await _pipeline.abort();
      return;
    }
    _streamState = AudioStreamState.streaming;
    _analysisStatus = AnalysisStatus.sendingData;
    _startTicker();
    _notify();
  }

  Future<void> stopStreaming() async {
    if (_streamState != AudioStreamState.streaming) return;
    _streamState = AudioStreamState.stopped;
    _analysisStatus = AnalysisStatus.uploading;
    _receivingData = false;
    _notify();

    final finished = await _pipeline.stop();
    _stopTicker();
    if (_disposed) return;
    if (finished && _analysisStatus == AnalysisStatus.uploading) {
      _analysisStatus = _backendReportedAnalyzing
          ? AnalysisStatus.analyzing
          : AnalysisStatus.waitingForAnalysis;
    }
    _notify();
  }

  void _onPipelineEvent(PipelineEvent event) {
    switch (event) {
      case PipelineStatsUpdated(:final stats):
        _stats = stats;
        _statsDirty = true;
      case PipelineFailed(:final error):
        _stopTicker();
        if (_streamState == AudioStreamState.streaming) {
          _streamState = AudioStreamState.interrupted;
        }
        _markFailed(error);
        _notify();
    }
  }

  // --------------------------------------------------------------- backend

  void _onBackendEvent(BackendEvent event) {
    // Ignore updates that don't belong to a session in progress, e.g. a
    // late or repeated response after completion or failure.
    if (!_analysisStatus.isInProgress) return;
    switch (event) {
      case AnalysisStarted():
        // While audio is still being sent, the transmission status stays
        // visible; the analysis step is shown once sending is done.
        _backendReportedAnalyzing = true;
        if (_analysisStatus == AnalysisStatus.waitingForAnalysis) {
          _analysisStatus = AnalysisStatus.analyzing;
        }
      case AnalysisResultReceived(:final result):
        _result = result;
        _analysisStatus = AnalysisStatus.analysisCompleted;
        _stopTicker();
      case AnalysisErrorReceived(:final message):
        _stopTicker();
        _markFailed(AppError(AppErrorKind.analysisFailed, detail: message));
    }
    _notify();
  }

  void _markFailed(AppError error) {
    if (_analysisStatus.isInProgress) _failedDuring = _analysisStatus;
    _analysisStatus = AnalysisStatus.analysisFailed;
    _error = error;
  }

  // ----------------------------------------------------------------- misc

  void dismissError() {
    if (_error == null) return;
    _error = null;
    _notify();
  }

  void _startTicker() {
    _ticker?.cancel();
    _ticker = Timer.periodic(const Duration(milliseconds: 250), (_) => _tick());
  }

  void _tick() {
    final last = _stats.lastPacketAt;
    final receiving = _streamState == AudioStreamState.streaming &&
        last != null &&
        DateTime.now().difference(last) < dataTimeout;
    if (receiving != _receivingData || _statsDirty) {
      _receivingData = receiving;
      _statsDirty = false;
      _notify();
    }
  }

  void _stopTicker() {
    _ticker?.cancel();
    _ticker = null;
    _receivingData = false;
    _statsDirty = false;
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _ticker?.cancel();
    unawaited(_scanSub?.cancel());
    for (final sub in _subscriptions) {
      unawaited(sub.cancel());
    }
    super.dispose();
  }
}
