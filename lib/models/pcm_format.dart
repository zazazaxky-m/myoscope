import 'package:flutter/foundation.dart';

/// Linear PCM, signed, little-endian.
@immutable
class PcmFormat {
  const PcmFormat({
    required this.sampleRate,
    required this.channels,
    required this.bitsPerSample,
  });

  /// Format used by the legacy MyoScope Android app (LiveMonitor.kt):
  /// 16 kHz, mono, 16-bit. Still to be confirmed against the stethoscope.
  static const PcmFormat legacyDefault =
      PcmFormat(sampleRate: 16000, channels: 1, bitsPerSample: 16);

  final int sampleRate;
  final int channels;
  final int bitsPerSample;

  int get bytesPerFrame => channels * bitsPerSample ~/ 8;
  int get byteRate => sampleRate * bytesPerFrame;

  Duration durationOf(int bytes) =>
      Duration(microseconds: bytes * 1000000 ~/ byteRate);

  @override
  bool operator ==(Object other) =>
      other is PcmFormat &&
      other.sampleRate == sampleRate &&
      other.channels == channels &&
      other.bitsPerSample == bitsPerSample;

  @override
  int get hashCode => Object.hash(sampleRate, channels, bitsPerSample);

  @override
  String toString() =>
      '${sampleRate ~/ 1000} kHz, ${channels == 1 ? 'mono' : '$channels ch'}, '
      '$bitsPerSample-bit';
}
