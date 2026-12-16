import 'dart:typed_data';

import 'package:flutter/foundation.dart';

/// One decoded unit of audio from the device, ready to forward.
///
/// The payload is opaque to the app: its encoding (PCM, codec, sample rate,
/// bit depth, channels) is defined by the hardware team and is forwarded to
/// the backend unchanged.
@immutable
class AudioChunk {
  const AudioChunk({required this.sequence, required this.payload});

  /// Monotonic sequence number used to detect loss and keep ordering.
  final int sequence;
  final Uint8List payload;
}
