/// Backend session and analysis state for the current streaming session.
enum AnalysisStatus {
  /// No backend session is open.
  notConnected,

  /// Session open; audio is being forwarded while it streams.
  sendingData,

  /// Streaming stopped; the remaining buffered audio is being sent.
  uploading,

  /// All audio sent; waiting for the backend to start or finish analysis.
  waitingForAnalysis,

  /// The backend reported that analysis is running.
  analyzing,

  /// The backend returned a result.
  analysisCompleted,

  /// Transmission or analysis failed.
  analysisFailed;

  bool get isInProgress => switch (this) {
        sendingData || uploading || waitingForAnalysis || analyzing => true,
        notConnected || analysisCompleted || analysisFailed => false,
      };
}
