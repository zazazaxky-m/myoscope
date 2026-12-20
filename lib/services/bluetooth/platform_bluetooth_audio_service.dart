import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:permission_handler/permission_handler.dart';

import '../../core/config/app_config.dart';
import '../../models/bluetooth_connection_state.dart';
import '../../models/bluetooth_device_model.dart';
import '../../models/pcm_format.dart';
import 'bluetooth_audio_service.dart';

/// Talks to the native audio bridge:
/// android/app/src/main/kotlin/.../StethoscopeAudioBridge.kt and
/// ios/Runner/StethoscopeAudioBridge.swift.
///
/// Channel contract
/// - method `myoscope/bluetooth_audio`:
///   checkAvailability -> 'ready' | 'disabled' | 'permission' | 'unsupported'
///   listDevices -> [{id, name, connected}]
///   connect {id}, disconnect, startAudio {sampleRate, channels},
///   stopAudio, setMuted {muted}
/// - event `myoscope/bluetooth_audio/pcm`: Uint8List PCM16LE chunks
/// - event `myoscope/bluetooth_audio/events`:
///   {type: 'disconnected'} | {type: 'playback', status: 'playing' |
///   'muted' | 'failed' | 'inactive'}
/// Error codes: device_not_connected, audio_input_unavailable,
/// audio_input_failed.
class PlatformBluetoothAudioService implements BluetoothAudioService {
  PlatformBluetoothAudioService() {
    _eventsSub = _eventsChannel.receiveBroadcastStream().listen(_onEvent);
  }

  static const MethodChannel _methods =
      MethodChannel('myoscope/bluetooth_audio');
  static const EventChannel _pcmChannel =
      EventChannel('myoscope/bluetooth_audio/pcm');
  static const EventChannel _eventsChannel =
      EventChannel('myoscope/bluetooth_audio/events');

  final StreamController<void> _disconnects =
      StreamController<void>.broadcast();
  final StreamController<PlaybackStatus> _playback =
      StreamController<PlaybackStatus>.broadcast();
  // Cancelled in dispose().
  // ignore: cancel_subscriptions
  StreamSubscription<dynamic>? _eventsSub;
  // Cancelled in _closeAudio().
  // ignore: cancel_subscriptions
  StreamSubscription<dynamic>? _pcmSub;
  StreamController<Uint8List>? _audio;

  @override
  Future<BluetoothAvailability> checkAvailability() async {
    final result = await _call<String>('checkAvailability');
    return switch (result) {
      'ready' => BluetoothAvailability.ready,
      'disabled' => BluetoothAvailability.disabled,
      'permission' => BluetoothAvailability.permissionRequired,
      _ => BluetoothAvailability.unsupported,
    };
  }

  @override
  Future<bool> requestPermissions() async {
    final permissions = [
      Permission.microphone,
      if (Platform.isAndroid) Permission.bluetoothConnect,
    ];
    final statuses = await permissions.request();
    return statuses.values.every((s) => s.isGranted);
  }

  @override
  Future<List<BluetoothDeviceModel>> listDevices() async {
    final raw = await _call<List<Object?>>('listDevices') ?? const [];
    return [
      for (final entry in raw.whereType<Map<Object?, Object?>>())
        BluetoothDeviceModel(
          id: entry['id']! as String,
          name: (entry['name'] as String?) ?? 'Unknown device',
          isAudioConnected: entry['connected'] == true,
        ),
    ];
  }

  @override
  Future<void> connect(BluetoothDeviceModel device) =>
      _call<void>('connect', {'id': device.id});

  @override
  Future<void> disconnect() async {
    await _closeAudio();
    await _call<void>('disconnect');
  }

  @override
  Stream<void> get unexpectedDisconnects => _disconnects.stream;

  @override
  Future<Stream<Uint8List>> startAudio(PcmFormat format) async {
    await _closeAudio();
    final controller = StreamController<Uint8List>();
    _audio = controller;
    // Subscribe before starting so no audio is lost.
    _pcmSub = _pcmChannel.receiveBroadcastStream().listen(
      (data) {
        if (data is Uint8List) controller.add(data);
      },
      onError: (Object e) => controller.addError(_map(e)),
      onDone: () => unawaited(controller.close()),
    );
    try {
      await _call<void>('startAudio', {
        'sampleRate': format.sampleRate,
        'channels': format.channels,
        'playbackFilter': AppConfig.playbackFilter,
      });
    } on Object {
      await _closeAudio();
      rethrow;
    }
    return controller.stream;
  }

  @override
  Future<void> stopAudio() async {
    await _call<void>('stopAudio');
    await _closeAudio();
  }

  @override
  Future<void> setPlaybackMuted(bool muted) =>
      _call<void>('setMuted', {'muted': muted});

  @override
  Stream<PlaybackStatus> get playbackStatus => _playback.stream;

  void _onEvent(dynamic event) {
    if (event is! Map) return;
    switch (event['type']) {
      case 'disconnected':
        _disconnects.add(null);
      case 'playback':
        _playback.add(switch (event['status']) {
          'playing' => PlaybackStatus.playing,
          'muted' => PlaybackStatus.muted,
          'failed' => PlaybackStatus.failed,
          _ => PlaybackStatus.inactive,
        });
    }
  }

  Future<void> _closeAudio() async {
    final sub = _pcmSub;
    final controller = _audio;
    _pcmSub = null;
    _audio = null;
    await sub?.cancel();
    // Not awaited: close() on a stream nobody listened to (a failed start)
    // never completes, which used to leave the app stuck on "Starting".
    unawaited(controller?.close());
  }

  Future<T?> _call<T>(String method, [Object? args]) async {
    try {
      return await _methods.invokeMethod<T>(method, args);
    } on PlatformException catch (e) {
      throw _map(e);
    }
  }

  static BluetoothAudioException _map(Object error) {
    if (error is! PlatformException) {
      return BluetoothAudioException(
          BluetoothAudioErrorKind.platform, error.toString());
    }
    final kind = switch (error.code) {
      'device_not_connected' => BluetoothAudioErrorKind.deviceNotConnected,
      'audio_input_unavailable' =>
        BluetoothAudioErrorKind.audioInputUnavailable,
      'audio_input_failed' => BluetoothAudioErrorKind.audioInputFailed,
      _ => BluetoothAudioErrorKind.platform,
    };
    return BluetoothAudioException(kind, error.message ?? error.code);
  }

  @override
  Future<void> dispose() async {
    await _closeAudio();
    await _eventsSub?.cancel();
    await _disconnects.close();
    await _playback.close();
  }
}
