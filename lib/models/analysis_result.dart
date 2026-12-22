import 'package:flutter/foundation.dart';

/// The server's analysis of one recording.
///
/// The app shows what the server sent. It never derives, interprets or adds
/// medical information.
@immutable
class AnalysisResult {
  const AnalysisResult({
    required this.receivedAt,
    required this.isMock,
    this.labelCode,
    this.probabilities = const {},
    this.fields = const {},
  });

  /// `normal`, `abnormal`, `poor_quality`, or a code of a newer server model.
  final String? labelCode;

  /// Probability per label code, 0 to 1.
  final Map<String, double> probabilities;

  /// Extra display-ready text (used by the mock server).
  final Map<String, String> fields;
  final DateTime receivedAt;

  /// True when produced by the mock backend. Mock results are never a real
  /// AI analysis and must always be labelled as simulated in the UI.
  final bool isMock;
}
