import 'dart:typed_data';

import '../../models/audio_chunk.dart';

/// Turns raw Bluetooth packets into ordered audio chunks.
///
/// This is where the device's packet format lives: headers, sequence
/// numbers, fragmentation and reassembly, checksums. A packet may yield zero
/// chunks (a fragment) or several. Throw [FormatException] for a packet that
/// fails validation.
abstract interface class AudioPacketDecoder {
  List<AudioChunk> decode(Uint8List packet);

  /// Clears reassembly state before a new stream.
  void reset();
}
