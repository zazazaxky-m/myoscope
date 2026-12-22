# Integration specifications and legacy findings

What the app is built on, what was taken from the legacy MyoScope projects,
and what still has to be confirmed. Nothing here has been tested with the real
stethoscope.

Legacy sources studied (read only, not modified):

- MyoScope Android app source and `model.tflite` (ZIP in `reference/`):
  `LiveMonitor.kt`, `RecordingFragment.kt`, `RecorderViewModel.kt`,
  `DoctorDetectionDetailViewModel.kt`, `WavEncoder.kt`.
- `bonifasiustrg/MyoScopeAlert` (older app generation).
- `zidanrizkyw/Backend-Myoscope` (Laravel API).
- `zidanrizkyw/Myoscope-Website` (React dashboard).

## 1. Bluetooth audio

**Taken from the legacy app (`LiveMonitor.kt`, `RecordingFragment.kt`):**

| Item | Value |
|------|-------|
| Transport | Bluetooth headset profile (HFP) microphone over SCO. No BLE, no GATT, no UUIDs |
| Device selection | Paired devices; only those in `BluetoothHeadset.connectedDevices` can be used; made active with hidden `setActiveDevice` (reflection, best effort) |
| SCO start | `startBluetoothSco`, 8 s timeout, 1.5 s delay after connect, 500 ms if SCO already on, 3 s grace for early DISCONNECTED reports |
| Capture | `AudioRecord`, source `UNPROCESSED`, 16 kHz, mono, 16-bit, preferred input `TYPE_BLUETOOTH_SCO`, AGC/NS/AEC off |
| Playback | `AudioTrack` stream, `USAGE_MEDIA`, wired headset if present else built-in speaker, Equalizer low-band boost |
| Playback DSP | Two cascaded one-pole LP/HP stages (25–100 Hz, gain 2), ×8, soft clip above 0.6, smoothing `0.85·prev + 0.15·x` |

**Changed on purpose:**

- The legacy app recorded the **processed playback signal**. This app records
  the original capture and applies the DSP to the speaker copy only.
- Capture and playback run on separate threads; a bounded queue (16 buffers)
  drops old playback audio instead of blocking capture.
- Fallback sources `VOICE_COMMUNICATION`, then `MIC`, if `UNPROCESSED` fails.
- The older `MyoScopeAlert` generation used SPP/RFCOMM at 8 kHz. That is not
  used here.

**To confirm with the hardware team:**

| # | Question |
|---|----------|
| H1 | Is the current stethoscope still an HFP headset (same as the legacy app)? |
| H2 | Is 16 kHz the real SCO rate (mSBC wideband), or does the device fall back to 8 kHz (CVSD)? Recordings would then be upsampled audio |
| H3 | Device name, so the picker can highlight it |
| H4 | Does the device need any start command, or does audio flow once SCO is open? |
| H5 | iOS: does it appear as a `bluetoothHFP` input? (iOS has no SCO control or paired-device list) |
| H6 | Android 12+: `startBluetoothSco` is deprecated in favour of `setCommunicationDevice`. Needs testing on recent phones |

## 2. Recording

- WAV, PCM 16-bit little-endian, 16 kHz mono; 44-byte header, patched with
  the size on stop and then re-read and validated.
- Written incrementally (write buffer capped at 2 MB).
- Stored in the app documents folder; only the latest recording is kept, older
  ones are deleted when a new session starts. An invalid recording is deleted.

## 3. Local model

**Model** (`assets/models/model.tflite`, 316 840 bytes), inspected with LiteRT:

| | |
|---|---|
| Input | `serving_default_input_layer_3:0`, `[1, 532]` float32 |
| Output | `StatefulPartitionedCall_1:0`, `[1, 1]` float32 (sigmoid) |
| Ops | FULLY_CONNECTED, LOGISTIC |

The app refuses to load a model with any other tensor shapes or types. This
file differs (sha256) from both models in the `MyoScopeAlert` repository.

**Preprocessing** (from `RecorderViewModel.kt`, ported to Dart):

- `LiveMonitor.kt` filter first (25–100 Hz band-pass, gain, soft clip,
  smoothing), on a copy: the legacy app recorded filtered audio, so its model
  read that. The WAV and the upload stay original.
- TarsosDSP 2.4 MFCC: frame 2048, hop 1024, 13 coefficients, 128 mel filters,
  300–3000 Hz, Hamming window. Coefficient 0 dropped; 12 per frame until 532
  values (45 frames, the first 2.94 s).
- TarsosDSP 2.4 has a filter-bank off-by-one (`centerFrequencies[i-1]`, fixed
  upstream in 2019). The port reproduces it, because the model was trained
  with 2.4.
- Z-score, clip to ±4.
- Checked against an independent NumPy implementation
  (`tool/legacy_mfcc_reference.py`): features agree within 1e-3, model output
  0.44732 on the unfiltered test signal. The filter is checked the same way.

**Changed on purpose:**

- Legacy code zero-padded short audio and returned all zeros on any error.
  This app requires 2.94 s and reports a preprocessing error instead.

**To confirm with the model team:**

| # | Question |
|---|----------|
| M1 | Is `> 0.5` = MI correct? The app follows the legacy app ("MI Detected" above 0.5, else "Normal") but words it as a first indication |
| M2 | Threshold, and whether it was calibrated |
| M3 | Standard deviation: population (`RecorderViewModel`) or sample, N−1 (`DoctorDetectionDetailViewModel`)? The app uses population; both are implemented (`StdMode`) |
| M4 | Was the model trained on filtered (playback) audio, as the legacy app recorded? The app now filters a copy before inference to match the legacy app. If it was trained on original audio, set `legacyFilter: false` |
| M5 | Is only the first 2.94 s meant to be used, or should longer recordings be windowed? |
| M6 | Expected audio rate: 16 kHz, or was training data at another rate? |

## 4. Backend

**Legacy backend (Laravel, Sanctum), for reference only:**

- `POST /api/add-detection` (patient token): multipart `condition` (required,
  the app's label) and `heartwave` (`.wav`). Stored under the client file
  name. Response `{success, message, status: 201, data: detection}`.
- The legacy backend runs no AI. The website's "re-predict" posts field
  `audio` to a separate `/predict` service without authentication.
- Security notes: `GET /api/admins` has no auth; files are stored under the
  client-supplied name.

**Current backend** (branch `main`, `https://myoscope.zacky.cloud`, OpenAPI at
`/api/v1/docs/openapi.json` and `/api/v1/auth/docs/openapi.json`), as used by
`HttpBackendApiService`:

| Step | Call |
|---|---|
| Account | `POST /api/v1/auth/register`: random e-mail (`@device.myoscope.invalid`) and password, name, consent. Once per phone, after the consent sheet |
| Token | `POST /api/v1/auth/login`, 15 minutes; the app logs in again when it expires |
| Upload | `POST /api/v1/detections`, multipart `file`; 3-120 s, max 20 MB. Answers 201 with `completed`, `pending` or `failed` |
| Pending | `GET /api/v1/detections/{id}` every 3 s, up to 3 minutes |
| Retry | If an upload's answer was lost, the app looks for the file's SHA-256 in `GET /api/v1/detections` before sending again |

Labels: `normal` = "Normal", `abnormal` = "Tidak normal", `poor_quality` =
"Tidak terdeteksi". Unknown codes are shown as they are.

**Open with the backend team:**

| # | Question |
|---|----------|
| B1 | A field for the phone's MI result, so doctors can see it |
| B2 | MI labels (e.g. STEMI, NSTEMI) for the server model and doctor review |
| B3 | Should phone accounts be marked as such, and cleaned up when unused? |

## 5. Platform setup

- Android permissions (in the manifest): `RECORD_AUDIO`, `BLUETOOTH_CONNECT`,
  `BLUETOOTH` (API ≤ 30), `MODIFY_AUDIO_SETTINGS`, `INTERNET`.
- iOS: `NSMicrophoneUsageDescription`, `NSBluetoothAlwaysUsageDescription`
  in Info.plist; `PERMISSION_MICROPHONE=1` in the Podfile (see README).
