import 'package:flutter/foundation.dart';

/// An analysis response as returned by the backend.
///
/// The backend response format is not specified yet, so the result is kept as
/// display-ready label/value pairs in the order the backend sent them. The app
/// never derives, interprets or adds medical information to these values.
@immutable
class AnalysisResult {
  const AnalysisResult({
    required this.fields,
    required this.receivedAt,
    required this.isMock,
  });

  final Map<String, String> fields;
  final DateTime receivedAt;

  /// True when produced by the mock backend. Mock results are never a real
  /// AI analysis and must always be labelled as simulated in the UI.
  final bool isMock;
}
