import 'dart:io';
import 'dart:typed_data';

import '../../models/pcm_format.dart';

const int kWavHeaderLength = 44;

class WavFormatException implements Exception {
  const WavFormatException(this.message);

  final String message;

  @override
  String toString() => 'WavFormatException: $message';
}

/// Canonical 44-byte PCM WAV header.
Uint8List buildWavHeader(PcmFormat format, int dataBytes) {
  final header = Uint8List(kWavHeaderLength);
  final b = ByteData.sublistView(header);
  void ascii(int offset, String s) {
    for (var i = 0; i < s.length; i++) {
      header[offset + i] = s.codeUnitAt(i);
    }
  }

  ascii(0, 'RIFF');
  b.setUint32(4, 36 + dataBytes, Endian.little);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  b.setUint32(16, 16, Endian.little);
  b.setUint16(20, 1, Endian.little); // PCM
  b.setUint16(22, format.channels, Endian.little);
  b.setUint32(24, format.sampleRate, Endian.little);
  b.setUint32(28, format.byteRate, Endian.little);
  b.setUint16(32, format.bytesPerFrame, Endian.little);
  b.setUint16(34, format.bitsPerSample, Endian.little);
  ascii(36, 'data');
  b.setUint32(40, dataBytes, Endian.little);
  return header;
}

class WavInfo {
  const WavInfo({
    required this.format,
    required this.dataOffset,
    required this.dataLength,
  });

  final PcmFormat format;
  final int dataOffset;
  final int dataLength;

  Duration get duration => format.durationOf(dataLength);
}

/// Parses a PCM WAV by walking its RIFF chunks (does not assume 44 bytes).
WavInfo parseWav(Uint8List bytes) {
  if (bytes.length < 12) throw const WavFormatException('File too short');
  final b = ByteData.sublistView(bytes);
  String tag(int o) => String.fromCharCodes(bytes.sublist(o, o + 4));
  if (tag(0) != 'RIFF' || tag(8) != 'WAVE') {
    throw const WavFormatException('Not a RIFF/WAVE file');
  }

  PcmFormat? format;
  var offset = 12;
  while (offset + 8 <= bytes.length) {
    final id = tag(offset);
    final size = b.getUint32(offset + 4, Endian.little);
    final body = offset + 8;
    if (id == 'fmt ') {
      if (size < 16 || body + 16 > bytes.length) {
        throw const WavFormatException('Truncated fmt chunk');
      }
      final audioFormat = b.getUint16(body, Endian.little);
      if (audioFormat != 1) {
        throw WavFormatException('Not linear PCM (format $audioFormat)');
      }
      format = PcmFormat(
        channels: b.getUint16(body + 2, Endian.little),
        sampleRate: b.getUint32(body + 4, Endian.little),
        bitsPerSample: b.getUint16(body + 14, Endian.little),
      );
    } else if (id == 'data') {
      if (format == null) throw const WavFormatException('data before fmt');
      if (body + size > bytes.length) {
        throw const WavFormatException('data chunk longer than file');
      }
      if (size % format.bytesPerFrame != 0) {
        throw const WavFormatException('data is not whole sample frames');
      }
      return WavInfo(format: format, dataOffset: body, dataLength: size);
    }
    offset = body + size + (size.isOdd ? 1 : 0);
  }
  throw const WavFormatException('No data chunk');
}

Future<WavInfo> readWavInfo(File file) async =>
    parseWav(await file.readAsBytes());

/// Reads 16-bit samples of a WAV file.
Int16List readPcm16(Uint8List wavBytes, WavInfo info) {
  if (info.format.bitsPerSample != 16) {
    throw WavFormatException(
        'Expected 16-bit, got ${info.format.bitsPerSample}');
  }
  final data = ByteData.sublistView(
    wavBytes,
    info.dataOffset,
    info.dataOffset + info.dataLength,
  );
  final out = Int16List(info.dataLength ~/ 2);
  for (var i = 0; i < out.length; i++) {
    out[i] = data.getInt16(i * 2, Endian.little);
  }
  return out;
}
