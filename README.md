# Myoscope mobile

Android and iOS app for the Myoscope heart sound monitoring system. It
connects to the stethoscope over Bluetooth, plays the heart sound live through
the phone speaker, records the session to a WAV file, runs the on-device model
on the recording, and sends the recording to the analysis server.

```
Stethoscope --Bluetooth HFP/SCO--> Phone
                                     |-- live playback (phone speaker, mute)
                                     |-- WAV recording (original audio)
                                     |      |-- replay
                                     |      |-- local model (model.tflite)
                                     |      '-- upload --> analysis server
                                     '-- level / status
```

The local prediction and the server result are shown separately. Neither is
presented as a diagnosis.

## Status

| Area | State |
|------|-------|
| Main screen: device, live monitoring, recording, local AI, backend cards | Implemented, widget tested |
| App state and independent failure handling | Implemented, unit tested |
| WAV recording (incremental, original PCM, validated) | Implemented, unit tested |
| Legacy MFCC preprocessing (Dart port of TarsosDSP 2.4) | Implemented, matches a NumPy reference |
| Local inference with LiteRT (`model.tflite`) | Implemented, real model tested on Windows host |
| Replay (play, pause, replay, seek, duration) | Implemented (`just_audio`), not tested on a phone |
| Android Bluetooth audio bridge (Kotlin, HFP/SCO) | Written, **not compiled or tested**: no Android SDK or device here |
| iOS Bluetooth audio bridge (Swift, AVAudioSession HFP) | Written, **not compiled or tested**: no Mac or device here |
| Backend upload | **Mocked**: the API contract is not specified |

Nothing has been tested with the real stethoscope, a real phone or a real
server. See [docs/INTEGRATION_SPECS.md](docs/INTEGRATION_SPECS.md) for the
open questions and the legacy findings.

## How it works

Based on the legacy MyoScope Android app (reference only, not modified):

1. **Bluetooth.** The stethoscope is a Bluetooth headset (HFP). Android lists
   paired devices; only one whose headset link is up can be chosen. The app
   opens the SCO audio channel (8 s timeout, 1.5 s settle delay, as in the
   legacy app). There is no BLE, UUID or packet protocol.
2. **Live playback.** Native code captures 16 kHz mono 16-bit audio and plays
   a copy through the phone speaker (wired headset if plugged in). On Android
   the legacy playback filter (25–100 Hz band-pass, gain, soft clip) is applied
   to the speaker copy only. Mute silences the speaker; recording continues.
3. **Recording.** The original, unfiltered audio goes to Dart and is written
   incrementally to a WAV file. Unlike the legacy app, the filtered playback
   signal is never recorded. Only the latest recording is kept on the phone.
4. **Replay** of the finished recording.
5. **Local AI.** After the recording is saved: legacy MFCC features (532
   values, from the first ~2.94 s) are computed off the UI thread, then
   `model.tflite` runs via LiteRT. Recordings shorter than 2.94 s fail with a
   clear message instead of being zero-padded. The raw model output is only
   shown in debug builds, labelled "Debug only. Not a diagnosis", because its
   meaning and threshold are unconfirmed.
6. **Upload** of the WAV (plus the local output, if any) to the backend. This
   runs even if the local prediction failed.
7. **Results.** Local and backend results each have their own card, status
   and error.

Failures stay separate: a local AI failure keeps the recording and still
uploads; an upload failure keeps the recording and local result; a playback
failure keeps monitoring and recording running; a capture error or disconnect
keeps what was recorded so far.

## Technology

- Flutter 3.50 stable (Dart 3.14), `material_ui`.
- `flutter_litert` (LiteRT, the successor of `tflite_flutter`),
  `just_audio`, `path_provider`, `permission_handler`.
- Native audio: Kotlin (`android/.../StethoscopeAudioBridge.kt`) and Swift
  (`ios/Runner/StethoscopeAudioBridge.swift`) behind one MethodChannel /
  EventChannel contract (documented in
  `lib/services/bluetooth/platform_bluetooth_audio_service.dart`).

## Setup

1. Install the Flutter SDK (stable) and run `flutter doctor`. Android needs
   the Android SDK; iOS needs macOS with Xcode.
2. `flutter pub get`
3. iOS only, after the first `pod install` creates `ios/Podfile`: enable the
   microphone permission for `permission_handler` in the Podfile's
   `post_install` block:
   ```ruby
   target.build_configurations.each do |config|
     config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] ||= ['$(inherited)', 'PERMISSION_MICROPHONE=1']
   end
   ```

## Run

```
flutter run
```

On Android and iOS this uses the real Bluetooth audio bridge and the real
model; the backend is always mocked for now. To run fully simulated:

```
flutter run --dart-define=MYOSCOPE_MOCK=true
```

Mock mode is the default on web and desktop. It simulates the device (quiet
noise, not a heart sound, nothing played aloud), skips the model, and uses a
mock server that uploads nothing. Every simulated part is labelled on screen.

Other settings:

- `--dart-define=MYOSCOPE_SHOW_RAW_OUTPUT=true|false` shows or hides the raw
  model output (default: shown in debug builds only).

## Tests

```
flutter analyze
flutter test
```

The tests include a check of the MFCC port against
`test/fixtures/legacy_mfcc_expected.json`, made by
`tool/legacy_mfcc_reference.py` (a NumPy re-implementation of TarsosDSP 2.4),
and an end-to-end run of the real `assets/models/model.tflite`.

## Architecture

```
lib/
  core/app_services.dart         composition root: mock vs production
  core/config/app_config.dart    --dart-define settings
  models/                        PCM format, recording, states, errors, results
  services/
    bluetooth/                   BluetoothAudioService: platform bridge + mock
    audio/monitoring_session.dart  fans audio out to recorder and level meter
    recording/                   WAV helpers, WavFileRecorder, in-memory mock
    playback/                    replay player (just_audio) + simulated
    inference/                   legacy MFCC, LiteRT service, analysis pipeline
    backend/                     BackendApiService interface + mock
  presentation/home/             HomeScreen, HomeViewModel, cards
android/.../StethoscopeAudioBridge.kt   HFP/SCO capture + playback
ios/Runner/StethoscopeAudioBridge.swift AVAudioSession HFP capture + playback
```

- Live playback runs natively next to capture, on its own thread with a
  bounded queue, so it never waits for Dart, the recorder, the model or the
  network.
- The recorder's write buffer is bounded (2 MB); the native side stops with
  an error rather than buffer without limit.
- `HomeViewModel` owns all screen state, with a separate status and error per
  section.

## Known limitations

- Native bridges are untested; expect fixes on first device run.
- Backend upload is a mock until the API contract is agreed.
- The model was trained on the legacy app's filtered recordings, while this
  app feeds it the original audio. Its output may differ; see the specs.
- iOS cannot list paired Bluetooth devices or force SCO like Android; it
  offers the Bluetooth HFP inputs the system currently exposes.
- No automatic reconnect after a disconnect.
