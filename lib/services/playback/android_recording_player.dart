import 'dart:async';

import 'package:flutter/services.dart';

import 'recording_player.dart';

/// Android replay through the phone speaker, via RecordingPlaybackBridge.kt.
///
/// Android sends ordinary media to connected Bluetooth earbuds; the native
/// player requests the built-in speaker (or a wired headset) instead.
class AndroidRecordingPlayer implements RecordingPlayer {
  static const MethodChannel _channel =
      MethodChannel('myoscope/recording_player');

  final StreamController<PlayerSnapshot> _snapshots =
      StreamController<PlayerSnapshot>.broadcast();
  Timer? _poll;
  bool _loaded = false;

  @override
  Stream<PlayerSnapshot> get snapshots => _snapshots.stream;

  Future<void> _call(String method, [Object? args]) async {
    final state = await _channel.invokeMapMethod<String, Object?>(method, args);
    _emit(state);
  }

  void _emit(Map<String, Object?>? state) {
    if (state == null || _snapshots.isClosed) return;
    final playing = state['playing'] == true;
    _snapshots.add(PlayerSnapshot(
      position: Duration(milliseconds: (state['position'] as int?) ?? 0),
      duration: Duration(milliseconds: (state['duration'] as int?) ?? 0),
      playing: playing,
      completed: state['completed'] == true,
    ));
    // Poll the position only while playing.
    if (playing) {
      _poll ??= Timer.periodic(
        const Duration(milliseconds: 200),
        (_) => unawaited(_call('state').catchError((Object _) {})),
      );
    } else {
      _poll?.cancel();
      _poll = null;
    }
  }

  @override
  Future<void> load(String path, Duration duration) async {
    await _call('load', {'path': path});
    _loaded = true;
  }

  @override
  Future<void> play() => _call('play');

  @override
  Future<void> pause() => _call('pause');

  @override
  Future<void> seek(Duration position) =>
      _call('seek', {'ms': position.inMilliseconds});

  @override
  Future<void> replay() async {
    await _call('seek', {'ms': 0});
    await _call('play');
  }

  @override
  Future<void> unload() async {
    _poll?.cancel();
    _poll = null;
    if (!_loaded) return;
    _loaded = false;
    await _channel.invokeMethod<void>('unload');
  }

  @override
  Future<void> dispose() async {
    await unload();
    await _snapshots.close();
  }
}
