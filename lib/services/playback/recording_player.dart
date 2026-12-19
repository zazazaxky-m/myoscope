import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:just_audio/just_audio.dart';

@immutable
class PlayerSnapshot {
  const PlayerSnapshot({
    this.position = Duration.zero,
    this.duration = Duration.zero,
    this.playing = false,
    this.completed = false,
  });

  final Duration position;
  final Duration duration;
  final bool playing;
  final bool completed;
}

/// Plays back a finished recording. Separate from live playback.
abstract interface class RecordingPlayer {
  Stream<PlayerSnapshot> get snapshots;
  Future<void> load(String path, Duration duration);
  Future<void> play();
  Future<void> pause();
  Future<void> seek(Duration position);
  Future<void> replay();
  Future<void> unload();
  Future<void> dispose();
}

class JustAudioRecordingPlayer implements RecordingPlayer {
  final AudioPlayer _player = AudioPlayer();

  @override
  Stream<PlayerSnapshot> get snapshots => _player.positionStream.map(
        (position) => PlayerSnapshot(
          position: position,
          duration: _player.duration ?? Duration.zero,
          playing: _player.playing,
          completed: _player.processingState == ProcessingState.completed,
        ),
      );

  @override
  Future<void> load(String path, Duration duration) async {
    await _player.setFilePath(path);
  }

  @override
  Future<void> play() async {
    if (_player.processingState == ProcessingState.completed) {
      await _player.seek(Duration.zero);
    }
    unawaited(_player.play());
  }

  @override
  Future<void> pause() => _player.pause();

  @override
  Future<void> seek(Duration position) => _player.seek(position);

  @override
  Future<void> replay() async {
    await _player.seek(Duration.zero);
    unawaited(_player.play());
  }

  @override
  Future<void> unload() => _player.stop();

  @override
  Future<void> dispose() => _player.dispose();
}

/// MOCK ONLY: moves a playhead without producing sound.
class SimulatedRecordingPlayer implements RecordingPlayer {
  final StreamController<PlayerSnapshot> _snapshots =
      StreamController<PlayerSnapshot>.broadcast();
  Timer? _timer;
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;

  @override
  Stream<PlayerSnapshot> get snapshots => _snapshots.stream;

  void _emit({bool completed = false}) => _snapshots.add(PlayerSnapshot(
        position: _position,
        duration: _duration,
        playing: _timer != null,
        completed: completed,
      ));

  @override
  Future<void> load(String path, Duration duration) async {
    _timer?.cancel();
    _timer = null;
    _position = Duration.zero;
    _duration = duration;
    _emit();
  }

  @override
  Future<void> play() async {
    if (_position >= _duration) _position = Duration.zero;
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(milliseconds: 200), (_) {
      _position += const Duration(milliseconds: 200);
      if (_position >= _duration) {
        _position = _duration;
        _timer?.cancel();
        _timer = null;
        _emit(completed: true);
      } else {
        _emit();
      }
    });
    _emit();
  }

  @override
  Future<void> pause() async {
    _timer?.cancel();
    _timer = null;
    _emit();
  }

  @override
  Future<void> seek(Duration position) async {
    _position = position;
    _emit();
  }

  @override
  Future<void> replay() async {
    _position = Duration.zero;
    await play();
  }

  @override
  Future<void> unload() => load('', Duration.zero);

  @override
  Future<void> dispose() async {
    _timer?.cancel();
    await _snapshots.close();
  }
}
