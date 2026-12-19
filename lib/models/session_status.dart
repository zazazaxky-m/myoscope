/// Live monitoring (audio in + live playback).
enum MonitorState {
  idle,
  ready,
  starting,
  monitoring,
  stopping,
  stopped,
  interrupted
}

enum RecordingStatus { none, recording, saving, saved, failed }

/// Availability of the on-device model.
enum ModelStatus { loading, ready, unavailable }

enum LocalAnalysisStatus { idle, waiting, running, completed, failed, skipped }

enum BackendAnalysisStatus {
  idle,
  waiting,
  uploading,
  processing,
  completed,
  failed,
  skipped,
}
