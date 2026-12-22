import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../../models/analysis_result.dart';
import '../../models/recording_info.dart';
import 'account_store.dart';
import 'backend_api_service.dart';

/// Client for the Myoscope server (detection-service and auth-service).
///
/// `POST /detections` stores the WAV and normally answers with the finished
/// analysis. If the server's AI is busy it answers `pending`, and the result
/// is polled. Nothing here logs tokens, credentials or audio.
class HttpBackendApiService implements BackendApiService {
  HttpBackendApiService({
    required String baseUrl,
    required AccountStore accounts,
    http.Client? client,
    this.readBytes = _readFile,
    this.requestTimeout = const Duration(seconds: 20),
    this.uploadTimeout = const Duration(seconds: 150),
    this.pollInterval = const Duration(seconds: 3),
    this.maxPolls = 60,
  })  : _api = '$baseUrl/api/v1',
        _accounts = accounts,
        _client = client ?? http.Client();

  final String _api;
  final AccountStore _accounts;
  final http.Client _client;
  final Future<Uint8List> Function(RecordingInfo recording) readBytes;
  final Duration requestTimeout;

  /// Long: the server runs its AI before it answers the upload.
  final Duration uploadTimeout;
  final Duration pollInterval;
  final int maxPolls;

  final StreamController<BackendEvent> _events =
      StreamController<BackendEvent>.broadcast();

  String? _token;
  DateTime _tokenExpires = DateTime.fromMillisecondsSinceEpoch(0);

  /// Bumped by [cancel]; older polls stop when it changes.
  int _generation = 0;

  /// What is known about the last recording, so a retry never stores it twice.
  String? _lastPath;
  String? _acceptedId;
  bool _uploadOutcomeUnknown = false;

  static Future<Uint8List> _readFile(RecordingInfo r) =>
      File(r.path).readAsBytes();

  @override
  Stream<BackendEvent> get events => _events.stream;

  @override
  Future<bool> hasConsent() async => await _accounts.read() != null;

  @override
  Future<void> giveConsent({String name = ''}) async {
    if (await hasConsent()) return;
    await _accounts.write(DeviceAccount.generate(name: name));
  }

  @override
  Future<void> submitRecording(RecordingSubmission submission) async {
    final generation = ++_generation;
    final recording = submission.recording;
    if (_lastPath != recording.path) {
      _lastPath = recording.path;
      _acceptedId = null;
      _uploadOutcomeUnknown = false;
    }

    Map<String, dynamic>? detection;
    if (_acceptedId case final id?) {
      detection = await _getDetection(id);
    } else {
      final Uint8List bytes;
      try {
        bytes = await readBytes(recording);
      } on FileSystemException catch (e) {
        throw BackendException(BackendErrorKind.rejected,
            'Recording could not be read: ${e.message}');
      }
      if (_uploadOutcomeUnknown) detection = await _findUploaded(bytes);
      detection ??= await _upload(bytes);
    }
    _acceptedId = _string(detection, 'id');
    _uploadOutcomeUnknown = false;
    if (generation != _generation) return;
    if (!_emitIfFinished(detection)) {
      _emit(const BackendProcessing());
      unawaited(_poll(_acceptedId!, generation));
    }
  }

  @override
  Future<void> cancel() async => _generation++;

  @override
  Future<void> dispose() async {
    _generation++;
    _client.close();
    await _events.close();
  }

  // ------------------------------------------------------------ recordings

  Future<Map<String, dynamic>> _upload(Uint8List bytes) async {
    // Log in first: a failure there means nothing was sent.
    await _accessToken();
    try {
      final response = await _authorized(
        (token) async {
          final request =
              http.MultipartRequest('POST', Uri.parse('$_api/detections'))
                ..headers['Authorization'] = 'Bearer $token'
                ..files.add(http.MultipartFile.fromBytes('file', bytes,
                    filename: 'recording.wav'));
          return http.Response.fromStream(await _client.send(request));
        },
        timeout: uploadTimeout,
      );
      return _expect(response, 201);
    } on BackendException catch (e) {
      // The server may have stored the file although no answer arrived.
      _uploadOutcomeUnknown = e.kind != BackendErrorKind.rejected;
      rethrow;
    }
  }

  Future<Map<String, dynamic>> _getDetection(String id) async => _expect(
      await _authorized((token) => _client.get(
          Uri.parse('$_api/detections/$id'),
          headers: {'Authorization': 'Bearer $token'})),
      200);

  Future<Map<String, dynamic>?> _findUploaded(Uint8List bytes) async {
    final page = _expect(
        await _authorized((token) => _client.get(
            Uri.parse('$_api/detections?limit=10'),
            headers: {'Authorization': 'Bearer $token'})),
        200);
    final hash = sha256.convert(bytes).toString();
    final items = page['items'];
    if (items is! List) throw _invalid('items missing');
    for (final item in items.whereType<Map<String, dynamic>>()) {
      final audio = item['audio'];
      if (audio is Map && audio['sha256'] == hash) return item;
    }
    return null;
  }

  Future<void> _poll(String id, int generation) async {
    for (var i = 0; i < maxPolls; i++) {
      await Future<void>.delayed(pollInterval);
      if (generation != _generation) return;
      try {
        final detection = await _getDetection(id);
        if (generation != _generation) return;
        if (_emitIfFinished(detection)) return;
      } on BackendException catch (e) {
        if (generation != _generation) return;
        // A dropped connection is retried; anything else is final.
        if (e.kind != BackendErrorKind.networkUnavailable &&
            e.kind != BackendErrorKind.timeout) {
          _emit(BackendAnalysisError(e.message));
          return;
        }
      }
    }
    if (generation == _generation) _emit(const BackendStillPending());
  }

  /// Emits the outcome and returns true, or returns false while pending.
  bool _emitIfFinished(Map<String, dynamic> detection) {
    switch (detection['status']) {
      case 'pending':
        return false;
      case 'failed':
        _emit(BackendAnalysisError(
            'Server: ${detection['failure_code'] ?? 'analysis failed'}'));
        return true;
      case 'completed':
        _emit(BackendResultReceived(_result(detection['prediction'])));
        return true;
      default:
        throw _invalid('unknown status');
    }
  }

  AnalysisResult _result(Object? prediction) {
    if (prediction
        case {
          'label': final String label,
          'probabilities': final Map<String, dynamic> probabilities,
        } when probabilities.values.every((v) => v is num)) {
      return AnalysisResult(
        labelCode: label,
        probabilities: {
          for (final e in probabilities.entries)
            e.key: (e.value as num).toDouble(),
        },
        receivedAt: DateTime.now(),
        isMock: false,
      );
    }
    throw _invalid('prediction missing');
  }

  void _emit(BackendEvent event) {
    if (!_events.isClosed) _events.add(event);
  }

  // --------------------------------------------------------------- account

  Future<String> _accessToken() async {
    final token = _token;
    if (token != null && DateTime.now().isBefore(_tokenExpires)) return token;

    final account = await _accounts.read();
    if (account == null) {
      throw const BackendException(
          BackendErrorKind.consentRequired, 'No consent given yet.');
    }
    if (!account.registered) await _register(account);

    final body = _expect(
        await _postJson('auth/login', {
          'email': account.email,
          'password': account.password,
          'refresh_token_transport': 'body',
        }),
        200);
    final lifetime = body['expires_in'];
    if (lifetime is! num) throw _invalid('expires_in missing');
    _tokenExpires =
        DateTime.now().add(Duration(seconds: lifetime.toInt() - 60));
    return _token = _string(body, 'access_token');
  }

  Future<void> _register(DeviceAccount account) async {
    final response = await _postJson('auth/register', {
      'email': account.email,
      'password': account.password,
      'full_name': account.displayName,
      // The account only exists after the user agreed on the consent sheet.
      'consents': {
        'health_data_processing': true,
        'research_participation': false,
      },
    });
    // 409: an earlier attempt succeeded but its answer was lost.
    if (response.statusCode != 409) _expect(response, 201);
    await _accounts.write(account.asRegistered());
  }

  // ------------------------------------------------------------------ http

  Future<http.Response> _postJson(String path, Map<String, dynamic> body) =>
      _send(
          () => _client.post(Uri.parse('$_api/$path'),
              headers: {'Content-Type': 'application/json'},
              body: jsonEncode(body)),
          requestTimeout);

  /// Sends with a token; logs in again once if the server refuses it.
  Future<http.Response> _authorized(
    Future<http.Response> Function(String token) send, {
    Duration? timeout,
  }) async {
    final limit = timeout ?? requestTimeout;
    var token = await _accessToken();
    var response = await _send(() => send(token), limit);
    if (response.statusCode == 401) {
      _token = null;
      token = await _accessToken();
      response = await _send(() => send(token), limit);
    }
    return response;
  }

  static Future<http.Response> _send(
      Future<http.Response> Function() request, Duration timeout) async {
    try {
      return await request().timeout(timeout);
    } on TimeoutException {
      throw const BackendException(
          BackendErrorKind.timeout, 'The server did not answer in time.');
    } on http.ClientException {
      throw const BackendException(
          BackendErrorKind.networkUnavailable, 'The connection failed.');
    } on IOException {
      throw const BackendException(
          BackendErrorKind.networkUnavailable, 'The connection failed.');
    }
  }

  static Map<String, dynamic> _expect(http.Response response, int status) {
    Object? body;
    try {
      body = jsonDecode(utf8.decode(response.bodyBytes));
    } on FormatException {
      body = null; // e.g. an HTML error page from a proxy
    }
    final code = response.statusCode;
    if (code == status) {
      if (body is Map<String, dynamic>) return body;
      throw _invalid('not a JSON object');
    }
    final problem = body is Map ? body['code'] : null;
    throw BackendException(
      code >= 500
          ? BackendErrorKind.serverUnavailable
          : BackendErrorKind.rejected,
      'HTTP $code${problem is String ? ' ($problem)' : ''}',
    );
  }

  static String _string(Map<String, dynamic> json, String key) {
    final value = json[key];
    if (value is String) return value;
    throw _invalid('$key missing');
  }

  static BackendException _invalid(String what) =>
      BackendException(BackendErrorKind.invalidResponse, what);
}
