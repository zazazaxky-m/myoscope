/// State of the audio stream coming from the device.
enum AudioStreamState {
  /// No device connected.
  idle,

  /// Device connected, not streaming.
  ready,

  /// Receiving audio and forwarding it to the backend.
  streaming,

  /// The stream ended unexpectedly (device, link or transmission failure).
  interrupted,

  /// The user stopped the stream.
  stopped,
}
