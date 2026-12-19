import 'dart:async';
import 'dart:collection';
import 'dart:io';
import 'dart:typed_data';

import '../../models/pcm_format.dart';
import '../../models/recording_info.dart';
import 'wav.dart';

class RecordingException implements Exception {
  const RecordingException(this.message);

  final String message;

  @override
  String toString() => 'RecordingException: $message';
}

/// Records the original, unmodified PCM of a session into a WAV.
abstract interface class AudioRecorder {
  Future<void> start(PcmFormat format);

  /// Appends PCM in arrival order. Never blocks the caller.
  void add(Uint8List pcm);

  /// Set once a write fails; later [add] calls are ignored.
  RecordingException? get failure;

  /// Finishes the WAV and validates it. Throws [RecordingException].
  Future<RecordingInfo> stop();

  /// Discards the recording in progress.
  Future<void> abort();
}

/// Writes PCM to disk incrementally, so memory use stays bounded by
/// [maxPendingBytes] no matter how long the session is.
class WavFileRecorder implements AudioRecorder {
  WavFileRecorder({
    required this.newFile,
    this.maxPendingBytes = 2 * 1024 * 1024,
  });

  /// Creates the destination file for a new recording.
  final Future<File> Function() newFile;
  final int maxPendingBytes;

  final Queue<Uint8List> _pending = Queue<Uint8List>();
  int _pendingBytes = 0;
  int _written = 0;
  File? _file;
  RandomAccessFile? _raf;
  PcmFormat? _format;
  DateTime? _startedAt;
  Future<void>? _writer;
  RecordingException? _failure;

  @override
  RecordingException? get failure => _failure;

  @override
  Future<void> start(PcmFormat format) async {
    if (_raf != null) throw StateError('Recording already in progress');
    _pending.clear();
    _pendingBytes = 0;
    _written = 0;
    _failure = null;
    _format = format;
    _startedAt = DateTime.now();
    try {
      final file = await newFile();
      final raf = await file.open(mode: FileMode.write);
      await raf.writeFrom(buildWavHeader(format, 0)); // patched on stop
      _file = file;
      _raf = raf;
    } on FileSystemException catch (e) {
      throw RecordingException(
          'Could not create the recording file: ${e.message}');
    }
  }

  @override
  void add(Uint8List pcm) {
    if (_raf == null || _failure != null || pcm.isEmpty) return;
    if (pcm.length % _format!.bytesPerFrame != 0) {
      _failure = const RecordingException('Audio chunk is not whole samples');
      return;
    }
    if (_pendingBytes + pcm.length > maxPendingBytes) {
      _failure =
          const RecordingException('Storage is too slow: write buffer full');
      return;
    }
    _pending.add(pcm);
    _pendingBytes += pcm.length;
    _writer ??= _drain();
  }

  Future<void> _drain() async {
    final raf = _raf!;
    try {
      while (_pending.isNotEmpty && _failure == null) {
        final chunk = _pending.removeFirst();
        _pendingBytes -= chunk.length;
        await raf.writeFrom(chunk);
        _written += chunk.length;
      }
    } on FileSystemException catch (e) {
      _failure =
          RecordingException('Writing the recording failed: ${e.message}');
    } finally {
      _writer = null;
    }
  }

  @override
  Future<RecordingInfo> stop() async {
    final raf = _raf;
    final file = _file;
    if (raf == null || file == null) throw StateError('Not recording');
    while (_writer != null) {
      await _writer;
      if (_pending.isNotEmpty && _failure == null) _writer ??= _drain();
    }
    _raf = null;
    try {
      try {
        if (_failure != null) throw _failure!;
        await raf.setPosition(0);
        await raf.writeFrom(buildWavHeader(_format!, _written));
        await raf.flush();
      } on FileSystemException catch (e) {
        throw RecordingException(
            'Finishing the recording failed: ${e.message}');
      } finally {
        await raf.close();
      }
      return await _validate(file);
    } on RecordingException {
      // An invalid recording is not kept on the phone.
      await _deleteQuietly(file);
      rethrow;
    }
  }

  static Future<void> _deleteQuietly(File file) async {
    try {
      if (await file.exists()) await file.delete();
    } on FileSystemException {
      // Nothing more to do.
    }
  }

  Future<RecordingInfo> _validate(File file) async {
    final WavInfo info;
    try {
      info = await readWavInfo(file);
    } on WavFormatException catch (e) {
      throw RecordingException('Saved file is not a valid WAV: ${e.message}');
    }
    if (info.format != _format) {
      throw const RecordingException(
          'Saved WAV format does not match the session');
    }
    if (info.dataLength != _written || info.dataLength == 0) {
      throw RecordingException(
        info.dataLength == 0
            ? 'No audio was recorded'
            : 'Saved WAV size does not match the audio received',
      );
    }
    return RecordingInfo(
      path: file.path,
      format: info.format,
      dataBytes: info.dataLength,
      recordedAt: _startedAt!,
    );
  }

  @override
  Future<void> abort() async {
    final raf = _raf;
    final file = _file;
    _raf = null;
    _pending.clear();
    _pendingBytes = 0;
    await _writer;
    await raf?.close();
    if (file != null) await _deleteQuietly(file);
  }
}

/// MOCK ONLY: keeps the WAV in memory (used in mock mode and on web, where
/// there is no file system).
class InMemoryWavRecorder implements AudioRecorder {
  final BytesBuilder _data = BytesBuilder(copy: false);
  PcmFormat? _format;
  DateTime? _startedAt;
  Uint8List? lastWav;

  @override
  RecordingException? get failure => null;

  @override
  Future<void> start(PcmFormat format) async {
    _data.clear();
    _format = format;
    _startedAt = DateTime.now();
  }

  @override
  void add(Uint8List pcm) => _data.add(pcm);

  @override
  Future<RecordingInfo> stop() async {
    final format = _format;
    if (format == null) throw StateError('Not recording');
    final pcm = _data.takeBytes();
    if (pcm.isEmpty) throw const RecordingException('No audio was recorded');
    lastWav =
        Uint8List.fromList([...buildWavHeader(format, pcm.length), ...pcm]);
    final info = parseWav(lastWav!);
    _format = null;
    return RecordingInfo(
      path: 'simulated_recording.wav',
      format: info.format,
      dataBytes: info.dataLength,
      recordedAt: _startedAt!,
      isMock: true,
    );
  }

  @override
  Future<void> abort() async {
    _data.clear();
    _format = null;
  }
}
