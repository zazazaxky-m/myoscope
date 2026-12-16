import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:myoscope/models/app_error.dart';
import 'package:myoscope/services/audio/audio_stream_service.dart';
import 'package:myoscope/services/audio/mock_packet_codec.dart';
import 'package:myoscope/services/backend/backend_api_service.dart';

import 'fakes.dart';

void main() {
  late FakeBluetoothService bluetooth;
  late FakeBackendApiService backend;
  late AudioStreamService pipeline;
  late List<PipelineEvent> events;

  Uint8List packet(int seq) => MockPacketCodec.encode(seq, Uint8List(8));

  setUp(() {
    bluetooth = FakeBluetoothService();
    backend = FakeBackendApiService();
    pipeline = AudioStreamService(
      bluetooth: bluetooth,
      backend: backend,
      decoder: MockPacketCodec(),
      maxQueuedChunks: 4,
    );
    events = [];
    pipeline.events.listen(events.add);
  });

  tearDown(() async {
    await pipeline.dispose();
  });

  test('forwards chunks to the backend in order while streaming', () async {
    await pipeline.start();
    for (var i = 0; i < 5; i++) {
      bluetooth.emitPacket(packet(i));
    }
    await settle();
    await settle();

    expect(backend.sentSequences, [0, 1, 2, 3, 4]);
    expect(pipeline.stats.packetsReceived, 5);
    expect(pipeline.stats.chunksSent, 5);
  });

  test('stop drains queued chunks then finishes the session', () async {
    await pipeline.start();
    backend.sendGate = Completer<void>();
    bluetooth
      ..emitPacket(packet(0))
      ..emitPacket(packet(1));
    await settle();

    final stopped = pipeline.stop();
    backend.sendGate!.complete();

    expect(await stopped, isTrue);
    expect(backend.sentSequences, [0, 1]);
    expect(backend.finished, isTrue);
    expect(pipeline.isActive, isFalse);
  });

  test('counts missing and duplicate sequence numbers', () async {
    await pipeline.start();
    bluetooth
      ..emitPacket(packet(0))
      ..emitPacket(packet(3)) // 1 and 2 missing
      ..emitPacket(packet(3)); // duplicate, dropped
    await settle();
    await settle();

    expect(pipeline.stats.missingChunks, 2);
    expect(pipeline.stats.duplicateChunks, 1);
    expect(backend.sentSequences, [0, 3]);
  });

  test('counts undecodable packets without failing', () async {
    await pipeline.start();
    bluetooth.emitPacket(Uint8List(2));
    await settle();

    expect(pipeline.stats.invalidPackets, 1);
    expect(pipeline.isActive, isTrue);
  });

  test('fails the session when the send buffer overflows', () async {
    await pipeline.start();
    backend.sendGate = Completer<void>(); // backend never answers
    for (var i = 0; i < 10; i++) {
      bluetooth.emitPacket(packet(i));
    }
    await settle();

    final failure = events.whereType<PipelineFailed>().single;
    expect(failure.error.kind, AppErrorKind.transmissionFailed);
    expect(pipeline.isActive, isFalse);
    expect(backend.cancelled, isTrue);
  });

  test('reports an unavailable backend when a send fails', () async {
    backend.sendError =
        const BackendException(BackendErrorKind.unavailable, 'offline');
    await pipeline.start();
    bluetooth.emitPacket(packet(0));
    await settle();
    await settle();

    final failure = events.whereType<PipelineFailed>().single;
    expect(failure.error.kind, AppErrorKind.backendUnavailable);
  });

  test('reports an interrupted stream when the device stream errors', () async {
    await pipeline.start();
    bluetooth.packets!.addError(Exception('link lost'));
    await settle();

    final failure = events.whereType<PipelineFailed>().single;
    expect(failure.error.kind, AppErrorKind.streamInterrupted);
  });

  test('start throws when the backend session cannot open', () async {
    backend.openError =
        const BackendException(BackendErrorKind.unavailable, 'offline');

    await expectLater(
      pipeline.start(),
      throwsA(isA<AppError>().having(
        (e) => e.kind,
        'kind',
        AppErrorKind.backendUnavailable,
      )),
    );
    expect(bluetooth.startStreamingCalls, 0);
  });
}
