import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:myoscope/models/pcm_format.dart';
import 'package:myoscope/models/recording_info.dart';
import 'package:myoscope/services/backend/account_store.dart';
import 'package:myoscope/services/backend/backend_api_service.dart';
import 'package:myoscope/services/backend/http_backend_api_service.dart';

class MemoryAccountStore implements AccountStore {
  DeviceAccount? account;

  @override
  Future<DeviceAccount?> read() async => account;

  @override
  Future<void> write(DeviceAccount a) async => account = a;
}

typedef Handler = FutureOr<http.Response> Function(http.Request request);

http.Response json(int status, Object body) =>
    http.Response(jsonEncode(body), status,
        headers: {'content-type': 'application/json'});

Map<String, dynamic> detection(String status, {String? sha}) => {
      'id': 'det-1',
      'status': status,
      'failure_code': status == 'failed' ? 'audio_not_decodable' : null,
      'audio': {'sha256': sha},
      'prediction': status == 'completed'
          ? {
              'label': 'normal',
              'probabilities': {
                'normal': 0.9,
                'abnormal': 0.1,
                'poor_quality': 0
              },
            }
          : null,
    };

void main() {
  final wav = Uint8List.fromList(List.generate(200, (i) => i));
  final submission = RecordingSubmission(
    recording: RecordingInfo(
      path: 'a.wav',
      format: PcmFormat.legacyDefault,
      dataBytes: 96000,
      recordedAt: DateTime(2026),
    ),
    localPrediction: null,
  );

  late MemoryAccountStore store;
  late List<String> calls;
  late Map<String, Handler> routes;
  late HttpBackendApiService service;
  late List<BackendEvent> events;

  setUp(() async {
    store = MemoryAccountStore();
    calls = [];
    events = [];
    routes = {
      'POST /auth/register': (_) => json(201, {'id': 'u'}),
      'POST /auth/login': (_) =>
          json(200, {'access_token': 'tok', 'expires_in': 900}),
      'POST /detections': (_) => json(201, detection('completed')),
    };
    service = HttpBackendApiService(
      baseUrl: 'https://server.test',
      accounts: store,
      readBytes: (_) async => wav,
      pollInterval: Duration.zero,
      uploadTimeout: const Duration(milliseconds: 100),
      maxPolls: 3,
      client: MockClient((request) async {
        final key =
            '${request.method} ${request.url.path.replaceFirst('/api/v1', '')}';
        calls.add(key);
        return routes[key]!(request);
      }),
    );
    service.events.listen(events.add);
  });

  tearDown(() => service.dispose());

  Future<void> settle() =>
      Future<void>.delayed(const Duration(milliseconds: 20));

  Matcher fails(BackendErrorKind kind) =>
      throwsA(isA<BackendException>().having((e) => e.kind, 'kind', kind));

  test('nothing is sent before consent', () async {
    expect(await service.hasConsent(), isFalse);
    await expectLater(service.submitRecording(submission),
        fails(BackendErrorKind.consentRequired));
    expect(calls, isEmpty);
  });

  test('registers once, logs in, uploads the WAV and returns the result',
      () async {
    late http.Request register, upload;
    routes['POST /auth/register'] = (r) {
      register = r;
      return json(201, {'id': 'u'});
    };
    routes['POST /detections'] = (r) {
      upload = r;
      return json(201, detection('completed'));
    };
    await service.giveConsent(name: ' Budi ');
    await service.submitRecording(submission);
    await service.submitRecording(RecordingSubmission(
      recording: RecordingInfo(
        path: 'b.wav',
        format: PcmFormat.legacyDefault,
        dataBytes: 96000,
        recordedAt: DateTime(2026),
      ),
      localPrediction: null,
    ));
    await settle();

    expect(calls, [
      'POST /auth/register',
      'POST /auth/login',
      'POST /detections',
      'POST /detections',
    ]);
    final body = jsonDecode(register.body) as Map<String, dynamic>;
    expect(body['full_name'], 'Budi');
    expect(body['email'], endsWith('@device.myoscope.invalid'));
    expect(body['consents'],
        {'health_data_processing': true, 'research_participation': false});
    expect(upload.headers['Authorization'], 'Bearer tok');
    expect(latin1.decode(upload.bodyBytes),
        allOf(contains('name="file"'), contains(latin1.decode(wav))));

    final result = events.whereType<BackendResultReceived>().first.result;
    expect(result.labelCode, 'normal');
    expect(result.probabilities['normal'], 0.9);
    expect(result.isMock, isFalse);
  });

  test('accounts are random and unnamed ones get a code', () {
    final a = DeviceAccount.generate(), b = DeviceAccount.generate();
    expect(a.email, isNot(b.email));
    expect(a.password, isNot(b.password));
    expect(a.password.length, inInclusiveRange(10, 128));
    expect(a.displayName, startsWith('Pengguna HP '));
    final copy = DeviceAccount.fromJson(
        jsonDecode(jsonEncode(a.asRegistered().toJson()))
            as Map<String, dynamic>);
    expect(copy.password, a.password);
    expect(copy.registered, isTrue);
  });

  test('a registration whose answer was lost continues with login', () async {
    routes['POST /auth/register'] = (_) => json(409, {'code': 'email_taken'});
    await service.giveConsent();
    await service.submitRecording(submission);
    expect(store.account!.registered, isTrue);
  });

  test('an expired token is replaced once', () async {
    var uploads = 0;
    routes['POST /detections'] = (_) => ++uploads == 1
        ? json(401, {'code': 'unauthorized'})
        : json(201, detection('completed'));
    await service.giveConsent();
    await service.submitRecording(submission);
    expect(calls.where((c) => c == 'POST /auth/login'), hasLength(2));
    expect(uploads, 2);
  });

  test('pending is polled until completed', () async {
    var polls = 0;
    routes['POST /detections'] = (_) => json(201, detection('pending'));
    routes['GET /detections/det-1'] =
        (_) => json(200, detection(++polls < 2 ? 'pending' : 'completed'));
    await service.giveConsent();
    await service.submitRecording(submission);
    await settle();
    expect(events.first, isA<BackendProcessing>());
    expect(events.last, isA<BackendResultReceived>());
    expect(polls, 2);
  });

  test('a long wait is reported; retry reads the same recording', () async {
    routes['POST /detections'] = (_) => json(201, detection('pending'));
    routes['GET /detections/det-1'] = (_) => json(200, detection('pending'));
    await service.giveConsent();
    await service.submitRecording(submission);
    await settle();
    expect(events.last, isA<BackendStillPending>());

    routes['GET /detections/det-1'] = (_) => json(200, detection('completed'));
    await service.submitRecording(submission);
    await settle();
    expect(events.last, isA<BackendResultReceived>());
    expect(calls.where((c) => c == 'POST /detections'), hasLength(1));
  });

  test('cancel stops polling', () async {
    routes['POST /detections'] = (_) => json(201, detection('pending'));
    routes['GET /detections/det-1'] = (_) => json(200, detection('completed'));
    await service.giveConsent();
    await service.submitRecording(submission);
    await service.cancel();
    await settle();
    expect(events.whereType<BackendResultReceived>(), isEmpty);
  });

  test('retry after a lost answer does not store the recording twice',
      () async {
    routes['POST /detections'] = (_) => Completer<http.Response>().future;
    routes['GET /detections'] = (_) => json(200, {
          'items': [
            detection('completed', sha: sha256.convert(wav).toString())
          ],
        });
    await service.giveConsent();
    await expectLater(
        service.submitRecording(submission), fails(BackendErrorKind.timeout));
    await service.submitRecording(submission);
    await settle();
    expect(events.last, isA<BackendResultReceived>());
    expect(calls.where((c) => c == 'POST /detections'), hasLength(1));
  });

  test('failed analysis is reported', () async {
    routes['POST /detections'] = (_) => json(201, detection('failed'));
    await service.giveConsent();
    await service.submitRecording(submission);
    await settle();
    expect(events.single, isA<BackendAnalysisError>());
  });

  test('errors keep their kind', () async {
    await service.giveConsent();
    for (final (Handler handler, kind) in [
      (
        (_) => json(422, {'code': 'audio_too_short'}),
        BackendErrorKind.rejected
      ),
      ((_) => http.Response('<html>', 502), BackendErrorKind.serverUnavailable),
      ((_) => http.Response('hello', 201), BackendErrorKind.invalidResponse),
      (
        (_) => json(201, {'id': 'x', 'status': 'completed'}),
        BackendErrorKind.invalidResponse
      ),
      (
        (_) => throw http.ClientException('offline'),
        BackendErrorKind.networkUnavailable
      ),
    ]) {
      routes['POST /detections'] = handler;
      routes['GET /detections'] = (_) => json(200, {'items': <Object>[]});
      routes['GET /detections/x'] =
          (_) => json(200, {'id': 'x', 'status': 'completed'});
      await expectLater(
        service.submitRecording(RecordingSubmission(
          recording: RecordingInfo(
            path: '$kind${calls.length}',
            format: PcmFormat.legacyDefault,
            dataBytes: 96000,
            recordedAt: DateTime(2026),
          ),
          localPrediction: null,
        )),
        fails(kind),
      );
    }
  });
}
