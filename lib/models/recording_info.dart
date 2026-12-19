import 'package:flutter/foundation.dart';

import 'pcm_format.dart';

/// A finalised, validated recording of one monitoring session.
@immutable
class RecordingInfo {
  const RecordingInfo({
    required this.path,
    required this.format,
    required this.dataBytes,
    required this.recordedAt,
    this.isMock = false,
  });

  /// Location of the WAV file. For the in-memory mock recorder this is a
  /// label, not a real path.
  final String path;
  final PcmFormat format;
  final int dataBytes;
  final DateTime recordedAt;
  final bool isMock;

  Duration get duration => format.durationOf(dataBytes);
  String get fileName => path.split(RegExp(r'[\\/]')).last;
}
