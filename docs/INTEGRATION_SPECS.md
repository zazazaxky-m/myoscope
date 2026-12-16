# Missing integration specifications

The app is built against interfaces. These specifications are still needed
before production implementations can be written. Until then the app runs
in **mock mode** only.

## 1. Hardware / Bluetooth (from the hardware team)

| # | Needed | Why | Where it plugs in |
|---|--------|-----|-------------------|
| H1 | Transport: BLE, Bluetooth Classic (SPP), or vendor SDK | Picks the library. BLE-only libraries (e.g. `flutter_reactive_ble`) cannot talk to Classic devices, and Classic on iOS needs MFi / External Accessory approval | `BluetoothService` implementation |
| H2 | Advertised name and/or Service UUID used to find the device | Scan filtering | `BluetoothService.scan` |
| H3 | Service and Characteristic UUIDs (audio data, control, status) | Discovery and subscription | `BluetoothService.connect` / `startStreaming` |
| H4 | Notify vs indicate on the audio characteristic | Subscription type, throughput | `startStreaming` |
| H5 | Start / stop streaming commands (or does it stream on connect?) | Stream control | `startStreaming` / `stopStreaming` |
| H6 | Packet format: header, sequence number, length, checksum/CRC | Ordering, loss detection, validation | `AudioPacketDecoder` |
| H7 | Fragmentation and reassembly rules, expected MTU | Packets larger than MTU | `AudioPacketDecoder` |
| H8 | Audio format: encoding/codec, sample rate, bit depth, channels | Needed by the backend, and for any future waveform | Forwarded as-is; also backend contract |
| H9 | Expected throughput (bytes/s) and packet interval | Queue sizing, "no data" timeout | `AudioStreamService.maxQueuedChunks`, `HomeViewModel.dataTimeout` |
| H10 | Pairing / bonding / encryption requirements | Connection flow, OS prompts | `connect` |
| H11 | Device status (battery, errors), if exposed | Optional UI | — |

## 2. Backend API (from the backend team)

| # | Needed | Why | Where it plugs in |
|---|--------|-----|-------------------|
| B1 | Transport: WebSocket, streaming HTTP (chunked), gRPC, or chunked REST uploads | Picks the client library | `BackendApiService` implementation |
| B2 | Base URL(s) per environment (HTTPS / WSS only) | Configuration via `--dart-define` | `AppConfig` |
| B3 | Authentication (API key, device token, none) and how the app gets it | Must not be hard-coded in source | `BackendApiService` |
| B4 | Session lifecycle: open, send audio, end-of-stream, cancel | Maps to `openSession` / `sendChunk` / `finishSession` / `cancelSession` | `BackendApiService` |
| B5 | Audio chunk message format (binary frames? base64? metadata such as sequence number and audio format) | Request payloads | `sendChunk` |
| B6 | Status messages (queued, analyzing, ...) and how they are delivered | Analysis status UI | `BackendEvent` mapping |
| B7 | Final result schema: which fields exist and which may be shown to the user | Result display | `AnalysisResult.fields` mapping |
| B8 | Error codes and retry rules; which errors are recoverable | Error states, retry | `BackendException` mapping |
| B9 | Timeouts, rate limits, max session length / size | Timeouts, backpressure policy | `AudioStreamService.requestTimeout` |
| B10 | Behaviour on network loss mid-stream: resume or restart? | Interruption handling | `AudioStreamService` |
| B11 | Does analysis run in real time during streaming, or only after end-of-stream? | Status sequencing | `HomeViewModel` |

## 3. Decisions taken in the meantime (revisit with the specs)

- **Backpressure:** the in-memory send queue is bounded (`maxQueuedChunks`,
  default 64). If it fills, the session is stopped and reported as a
  transmission failure instead of silently dropping audio.
- **Ordering:** chunks are sent one at a time, in arrival order. Duplicate
  sequence numbers are dropped, gaps are counted and shown as "missing packets".
- **Interruption:** if the device disconnects or the stream breaks, the
  backend session is cancelled and the analysis is marked failed. No partial
  result is shown.
- **Results:** shown as the label/value pairs the backend returns, without
  interpretation. Mock results are always labelled as simulated.
- **No storage:** audio and results are kept in memory for the current
  session only and never logged.

## 4. Platform setup needed for a real Bluetooth implementation

Add once the transport is known (after running `flutter create`):

- **Android** (`android/app/src/main/AndroidManifest.xml`): `BLUETOOTH_SCAN`
  (with `neverForLocation` if location isn't derived), `BLUETOOTH_CONNECT`
  for Android 12+, and `BLUETOOTH`, `BLUETOOTH_ADMIN`,
  `ACCESS_FINE_LOCATION` with `maxSdkVersion="30"` for older versions.
- **iOS** (`ios/Runner/Info.plist`): `NSBluetoothAlwaysUsageDescription`.
  `UIBackgroundModes: bluetooth-central` only if streaming must continue in
  the background. Bluetooth Classic accessories additionally need MFi and
  `UISupportedExternalAccessoryProtocols`.
