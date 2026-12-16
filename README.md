# Myoscope mobile

Android and iOS app for the Myoscope heart sound monitoring system. It
connects to the heart sound device over Bluetooth, relays the audio stream to
the external AI backend in real time, and shows the backend's analysis status
and response.

```
Heart sound device --Bluetooth--> Mobile app --HTTPS/WSS--> AI backend
                                       ^                         |
                                       +---- status / result ----+
```

The app moves data and shows status only. It does not analyse audio,
diagnose, or add medical interpretation to what the backend returns.

## Status

| Area | State |
|------|-------|
| Main screen UI, design system | Implemented |
| App state machine (connection / stream / analysis) | Implemented, unit tested |
| Streaming pipeline (ordering, gap detection, bounded queue, failure handling) | Implemented, unit tested |
| Bluetooth device integration | **Mocked**: interface only, waiting for hardware spec |
| Packet decoding | **Mocked**: invented test format, waiting for hardware spec |
| Backend integration | **Mocked**: interface only, waiting for API spec |
| Android / iOS platform folders | Generated (`flutter create`), default config |
| Bluetooth permissions in manifests | Not added yet (depends on BLE vs Classic) |

Nothing here has been tested with the real device or backend. See
[docs/INTEGRATION_SPECS.md](docs/INTEGRATION_SPECS.md) for what is missing.

## Technology

- Flutter (Dart 3), one codebase for Android and iOS.
- Built and tested with Flutter 3.50 stable (Dart 3.14).
- UI: `material_ui` (the Material library Flutter now ships separately).
- State: `ChangeNotifier` view model with `ListenableBuilder`; no other
  third-party packages yet. Bluetooth and network libraries are added once the hardware
  and backend transports are known.

## Setup

1. Install the Flutter SDK (stable) and run `flutter doctor`. Android needs
   Android Studio or the Android SDK; iOS needs macOS with Xcode.
2. Get dependencies: `flutter pub get`

## Run

- Android: start an emulator or connect a phone, then `flutter run`
- iOS (macOS with Xcode): `open -a Simulator`, then `flutter run`

## Mock mode

Mock mode is on by default, because no production integration exists yet:

```
flutter run --dart-define=MYOSCOPE_MOCK=true
```

It uses `MockBluetoothService` (a simulated device sending silence, not heart
sounds) and `MockBackendApiService` (a simulated response that says no
analysis was performed). The app shows a "Mock mode" banner, and mock results
carry a "Simulated. Not a medical analysis" label.

`--dart-define=MYOSCOPE_MOCK=false` currently stops at startup with an
explanation, until the production services are written.

## Tests

```
flutter analyze
flutter test
```

## Architecture

```
lib/
  main.dart, app.dart            entry point, app root
  core/
    app_services.dart            composition root: mock vs production services
    config/app_config.dart       --dart-define settings
    theme/                       colours, spacing, type, theme
  models/                        states, device, chunk, result, error, stats
  services/
    bluetooth/                   BluetoothService interface + mock
    audio/                       AudioStreamService (relay pipeline),
                                 AudioPacketDecoder interface + mock codec
    backend/                     BackendApiService interface + mock
  presentation/
    home/                        HomeScreen, HomeViewModel, cards, picker
    widgets/                     shared UI pieces
```

Data flow:

```
BluetoothService.startStreaming()  raw packets
  -> AudioPacketDecoder             ordered AudioChunks
  -> AudioStreamService             sequence check, bounded queue, one-at-a-time send
  -> BackendApiService.sendChunk()
BackendApiService.events            status / result / error
  -> HomeViewModel                  single owner of all screen state
  -> HomeScreen
```

- `BluetoothService` knows nothing about the backend; `BackendApiService`
  knows nothing about Bluetooth. Only `AudioStreamService` connects them.
- `HomeViewModel` owns every state transition, so connection, streaming and
  analysis states cannot contradict each other. A state is shown as
  successful only after the operation has succeeded.
- Widgets contain no Bluetooth or network logic.

To add a real integration, implement `BluetoothService`,
`AudioPacketDecoder` and `BackendApiService`, then construct them in
`AppServices.create` when mocks are off.

## Design

Simple single-screen medical UI: light neutral background, white cards, navy
text, medical blue accent (60/30/10), green/amber/red only for real states.
8-point spacing, four type sizes and two weights, touch targets of 44 pt or
more, primary action pinned at the bottom in the thumb zone, a step timeline
for analysis progress, and a data activity dot instead of a waveform (no
waveform is drawn until the audio format is known). Animations are subtle and
respect the system reduce-motion setting.

## Known limitations

- No real Bluetooth or backend integration yet (mock only).
- Bluetooth permissions are not declared yet (depends on BLE vs Classic).
- No waveform: the audio format is unknown, so samples can't be read correctly.
- The app does not reconnect automatically after a device disconnect.
- The app stores no audio or results; closing it discards the session.
