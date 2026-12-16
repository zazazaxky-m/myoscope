import 'dart:typed_data';

import '../../models/audio_chunk.dart';
import 'audio_packet_decoder.dart';

/// MOCK ONLY. An invented packet format for development, NOT the device
/// protocol: bytes 0-3 are a big-endian uint32 sequence number, the rest is
/// payload. Replace with a decoder for the hardware team's real format.
class MockPacketCodec implements AudioPacketDecoder {
  static const int headerLength = 4;

  static Uint8List encode(int sequence, Uint8List payload) {
    final bytes = Uint8List(headerLength + payload.length);
    ByteData.sublistView(bytes).setUint32(0, sequence, Endian.big);
    bytes.setRange(headerLength, bytes.length, payload);
    return bytes;
  }

  @override
  List<AudioChunk> decode(Uint8List packet) {
    if (packet.length < headerLength) {
      throw const FormatException('Packet shorter than header');
    }
    final sequence = ByteData.sublistView(packet).getUint32(0, Endian.big);
    return [
      AudioChunk(sequence: sequence, payload: packet.sublist(headerLength)),
    ];
  }

  @override
  void reset() {}
}
