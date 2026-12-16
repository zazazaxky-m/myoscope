import 'package:flutter/foundation.dart';

/// Counters for the current device -> backend streaming session.
@immutable
class PipelineStats {
  const PipelineStats({
    this.packetsReceived = 0,
    this.bytesReceived = 0,
    this.chunksSent = 0,
    this.bytesSent = 0,
    this.missingChunks = 0,
    this.duplicateChunks = 0,
    this.invalidPackets = 0,
    this.lastPacketAt,
  });

  final int packetsReceived;
  final int bytesReceived;
  final int chunksSent;
  final int bytesSent;

  /// Chunks skipped in the sequence (lost in transit from the device).
  final int missingChunks;

  /// Chunks dropped because their sequence number was already seen.
  final int duplicateChunks;

  /// Packets that could not be decoded.
  final int invalidPackets;

  final DateTime? lastPacketAt;

  PipelineStats copyWith({
    int? packetsReceived,
    int? bytesReceived,
    int? chunksSent,
    int? bytesSent,
    int? missingChunks,
    int? duplicateChunks,
    int? invalidPackets,
    DateTime? lastPacketAt,
  }) {
    return PipelineStats(
      packetsReceived: packetsReceived ?? this.packetsReceived,
      bytesReceived: bytesReceived ?? this.bytesReceived,
      chunksSent: chunksSent ?? this.chunksSent,
      bytesSent: bytesSent ?? this.bytesSent,
      missingChunks: missingChunks ?? this.missingChunks,
      duplicateChunks: duplicateChunks ?? this.duplicateChunks,
      invalidPackets: invalidPackets ?? this.invalidPackets,
      lastPacketAt: lastPacketAt ?? this.lastPacketAt,
    );
  }
}
