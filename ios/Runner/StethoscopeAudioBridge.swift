import AVFoundation
import Flutter

/// Stethoscope audio on iOS: a Bluetooth HFP headset input via AVAudioSession.
///
/// iOS cannot list paired devices or force SCO the way Android does. The
/// session uses .playAndRecord with .allowBluetooth (HFP), and the device
/// list is the available Bluetooth HFP inputs. Capture is converted to the
/// requested format (16 kHz mono Int16) and sent to Dart unmodified. Live
/// playback uses a separate player node fed with a copy and never blocks
/// capture.
///
/// NOT TESTED: written without a Mac, Xcode or stethoscope.
final class StethoscopeAudioBridge: NSObject, FlutterStreamHandler {
  private let methods: FlutterMethodChannel
  private let pcmChannel: FlutterEventChannel
  private let eventsChannel: FlutterEventChannel
  private var pcmSink: FlutterEventSink?
  private var eventsSink: FlutterEventSink?
  private let eventsHandler = EventsHandler()

  private let session = AVAudioSession.sharedInstance()
  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private var converter: AVAudioConverter?
  private var outputFormat: AVAudioFormat?
  private var selectedPortUID: String?
  private var running = false
  private var muted = false
  /// Playback buffers scheduled but not yet played. Bounded.
  private var scheduledBuffers = 0
  private let maxScheduledBuffers = 16

  init(messenger: FlutterBinaryMessenger) {
    methods = FlutterMethodChannel(name: "myoscope/bluetooth_audio", binaryMessenger: messenger)
    pcmChannel = FlutterEventChannel(name: "myoscope/bluetooth_audio/pcm", binaryMessenger: messenger)
    eventsChannel = FlutterEventChannel(name: "myoscope/bluetooth_audio/events", binaryMessenger: messenger)
    super.init()
    methods.setMethodCallHandler { [weak self] call, result in self?.handle(call, result) }
    pcmChannel.setStreamHandler(self)
    eventsHandler.onSink = { [weak self] sink in self?.eventsSink = sink }
    eventsChannel.setStreamHandler(eventsHandler)

    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(routeChanged(_:)),
                       name: AVAudioSession.routeChangeNotification, object: nil)
    center.addObserver(self, selector: #selector(interrupted(_:)),
                       name: AVAudioSession.interruptionNotification, object: nil)
  }

  // MARK: FlutterStreamHandler (PCM)

  func onListen(withArguments arguments: Any?, eventSink events: @escaping FlutterEventSink) -> FlutterError? {
    pcmSink = events
    return nil
  }

  func onCancel(withArguments arguments: Any?) -> FlutterError? {
    pcmSink = nil
    return nil
  }

  // MARK: Methods

  private func handle(_ call: FlutterMethodCall, _ result: @escaping FlutterResult) {
    let args = call.arguments as? [String: Any]
    switch call.method {
    case "checkAvailability":
      result(availability())
    case "listDevices":
      result(listDevices())
    case "connect":
      connect(args?["id"] as? String, result)
    case "disconnect":
      stopAudio()
      selectedPortUID = nil
      try? session.setActive(false, options: .notifyOthersOnDeactivation)
      result(nil)
    case "startAudio":
      startAudio(sampleRate: args?["sampleRate"] as? Int ?? 16000,
                 channels: args?["channels"] as? Int ?? 1, result)
    case "stopAudio":
      stopAudio()
      result(nil)
    case "setMuted":
      muted = args?["muted"] as? Bool ?? false
      player.volume = muted ? 0 : 1
      if running { emitPlayback(muted ? "muted" : "playing") }
      result(nil)
    default:
      result(FlutterMethodNotImplemented)
    }
  }

  private func availability() -> String {
    switch session.recordPermission {
    case .granted: return "ready"
    default: return "permission"
    }
  }

  private func configureSession() throws {
    try session.setCategory(.playAndRecord, mode: .measurement,
                            options: [.allowBluetooth, .defaultToSpeaker])
    try session.setActive(true)
  }

  private func bluetoothInputs() -> [AVAudioSessionPortDescription] {
    (session.availableInputs ?? []).filter { $0.portType == .bluetoothHFP }
  }

  private func listDevices() -> Any {
    do { try configureSession() } catch {
      return FlutterError(code: "audio_input_unavailable", message: "Audio session unavailable", details: nil)
    }
    return bluetoothInputs().map { ["id": $0.uid, "name": $0.portName, "connected": true] }
  }

  private func connect(_ id: String?, _ result: FlutterResult) {
    guard let port = bluetoothInputs().first(where: { $0.uid == id }) else {
      result(FlutterError(code: "device_not_connected", message: "The Bluetooth headset input is not available", details: nil))
      return
    }
    do {
      try session.setPreferredInput(port)
      selectedPortUID = port.uid
      result(nil)
    } catch {
      result(FlutterError(code: "audio_input_unavailable", message: "Could not select the Bluetooth input", details: nil))
    }
  }

  // MARK: Audio

  private func startAudio(sampleRate: Int, channels: Int, _ result: FlutterResult) {
    stopAudio()
    guard selectedPortUID != nil else {
      result(FlutterError(code: "device_not_connected", message: "No device selected", details: nil))
      return
    }
    guard let target = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: Double(sampleRate),
                                     channels: AVAudioChannelCount(channels), interleaved: true) else {
      result(FlutterError(code: "audio_input_failed", message: "Unsupported format", details: nil))
      return
    }
    do {
      try configureSession()
      if let port = bluetoothInputs().first(where: { $0.uid == selectedPortUID }) {
        try session.setPreferredInput(port)
      }
      try session.overrideOutputAudioPort(.speaker)
    } catch {
      result(FlutterError(code: "audio_input_unavailable", message: "Bluetooth audio input unavailable", details: nil))
      return
    }
    guard session.currentRoute.inputs.contains(where: { $0.portType == .bluetoothHFP }) else {
      result(FlutterError(code: "audio_input_unavailable", message: "The Bluetooth headset is not the active input", details: nil))
      return
    }

    let input = engine.inputNode
    let inputFormat = input.outputFormat(forBus: 0)
    guard let conv = AVAudioConverter(from: inputFormat, to: target),
          let playFormat = AVAudioFormat(standardFormatWithSampleRate: Double(sampleRate), channels: 1) else {
      result(FlutterError(code: "audio_input_failed", message: "Audio conversion unavailable", details: nil))
      return
    }
    converter = conv
    outputFormat = target

    engine.attach(player)
    engine.connect(player, to: engine.mainMixerNode, format: playFormat)
    input.installTap(onBus: 0, bufferSize: 1024, format: inputFormat) { [weak self] buffer, _ in
      self?.onCapture(buffer, playFormat: playFormat)
    }
    do {
      try engine.start()
    } catch {
      input.removeTap(onBus: 0)
      result(FlutterError(code: "audio_input_failed", message: "Audio engine could not start", details: nil))
      return
    }
    running = true
    scheduledBuffers = 0
    player.volume = muted ? 0 : 1
    player.play()
    emitPlayback(muted ? "muted" : "playing")
    result(nil)
  }

  /// Runs on the audio thread. Converts, sends the original PCM to Dart and
  /// schedules a playback copy without waiting for either.
  private func onCapture(_ buffer: AVAudioPCMBuffer, playFormat: AVAudioFormat) {
    guard running, let conv = converter, let format = outputFormat else { return }
    let ratio = format.sampleRate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 16
    guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return }
    var supplied = false
    var error: NSError?
    conv.convert(to: out, error: &error) { _, status in
      if supplied { status.pointee = .noDataNow; return nil }
      supplied = true
      status.pointee = .haveData
      return buffer
    }
    if error != nil || out.frameLength == 0 { return }

    let frames = Int(out.frameLength)
    guard let samples = out.int16ChannelData?[0] else { return }
    let data = Data(bytes: samples, count: frames * 2)
    DispatchQueue.main.async { [weak self] in
      guard let self, self.running else { return }
      self.pcmSink?(FlutterStandardTypedData(bytes: data))
    }

    // Live playback copy (playback DSP is Android-only for now).
    if scheduledBuffers < maxScheduledBuffers,
       let play = AVAudioPCMBuffer(pcmFormat: playFormat, frameCapacity: AVAudioFrameCount(frames)),
       let dst = play.floatChannelData?[0] {
      play.frameLength = AVAudioFrameCount(frames)
      for i in 0..<frames { dst[i] = Float(samples[i]) / 32768 }
      scheduledBuffers += 1
      player.scheduleBuffer(play) { [weak self] in
        DispatchQueue.main.async { self?.scheduledBuffers -= 1 }
      }
    }
  }

  private func stopAudio() {
    let wasRunning = running
    running = false
    engine.inputNode.removeTap(onBus: 0)
    player.stop()
    engine.stop()
    if engine.attachedNodes.contains(player) { engine.detach(player) }
    converter = nil
    if wasRunning { emitPlayback("inactive") }
  }

  private func fail(_ message: String) {
    guard running else { return }
    stopAudio()
    pcmSink?(FlutterError(code: "audio_input_failed", message: message, details: nil))
  }

  private func emitPlayback(_ status: String) {
    eventsSink?(["type": "playback", "status": status])
  }

  @objc private func routeChanged(_ note: Notification) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.selectedPortUID != nil else { return }
      let stillThere = self.bluetoothInputs().contains { $0.uid == self.selectedPortUID }
      if !stillThere {
        self.fail("The stethoscope disconnected")
        self.selectedPortUID = nil
        self.eventsSink?(["type": "disconnected"])
      }
    }
  }

  @objc private func interrupted(_ note: Notification) {
    guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
          AVAudioSession.InterruptionType(rawValue: raw) == .began else { return }
    DispatchQueue.main.async { [weak self] in self?.fail("Audio was interrupted by the system") }
  }
}

private final class EventsHandler: NSObject, FlutterStreamHandler {
  var onSink: ((FlutterEventSink?) -> Void)?

  func onListen(withArguments arguments: Any?, eventSink events: @escaping FlutterEventSink) -> FlutterError? {
    onSink?(events)
    return nil
  }

  func onCancel(withArguments arguments: Any?) -> FlutterError? {
    onSink?(nil)
    return nil
  }
}
