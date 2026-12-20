"""Decode uploaded audio bytes into a mono float32 waveform, with validation.

Rules (see docs/ARCHITECTURE.md):

* Never trust the file name or the client's Content-Type: the bytes are probed.
* Never compute WAV header offsets by hand. Headers are not always 44 bytes
  (FFmpeg writes 78, and chunks such as LIST/fact/bext may appear anywhere).
  libsndfile parses the RIFF chunks; anything it cannot read goes to FFmpeg.
* Memory is bounded: at most ``max_duration_sec + 1`` seconds are decoded,
  and channels are mixed down to mono while reading.
"""

from __future__ import annotations

import io
import json
import math
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile as sf

from .errors import (
    AudioEmptyError,
    AudioNotDecodableError,
    AudioTooLargeError,
    AudioTooLongError,
    AudioTooShortError,
    AudioUnsupportedError,
)

# Demuxers FFmpeg may use for uploads. Anything else (playlists, image formats,
# concat scripts) is refused before it is parsed; only local files may be opened.
FFMPEG_FORMAT_WHITELIST = "wav,w64,aiff,caf,flac,ogg,mp3,aac,mov,mp4,m4a,3gp,matroska,webm,amr"
FFMPEG_TIMEOUT_SEC = 30
MAX_CHANNELS = 32


@dataclass(frozen=True)
class AudioLimits:
    max_bytes: int = 20 * 1024 * 1024
    min_duration_sec: float = 3.0
    max_duration_sec: float = 120.0
    min_sample_rate: int = 1_000
    max_sample_rate: int = 384_000


DEFAULT_LIMITS = AudioLimits()


@dataclass(frozen=True)
class DecodedAudio:
    waveform: np.ndarray
    """Mono, float32, shape ``(n_samples,)``, nominal range [-1, 1]."""
    sample_rate: int
    """Sample rate of the uploaded file (no resampling applied yet)."""
    channels: int
    """Channel count of the uploaded file (the waveform is already mono)."""
    duration_sec: float
    container: str
    codec: str
    decoder: str
    """``soundfile`` or ``ffmpeg``."""


class _NotHandledError(Exception):
    """Internal: this decoder cannot read the bytes, try the next one."""


def decode_audio(data: bytes, limits: AudioLimits = DEFAULT_LIMITS) -> DecodedAudio:
    """Decode and validate ``data``. Raises a subclass of ``AudioError`` on rejection."""
    if not data:
        raise AudioEmptyError("The uploaded file is empty.")
    if len(data) > limits.max_bytes:
        raise AudioTooLargeError(
            f"The file is larger than the {limits.max_bytes // (1024 * 1024)} MB limit."
        )

    try:
        decoded = _decode_with_soundfile(data, limits)
    except _NotHandledError:
        decoded = _decode_with_ffmpeg(data, limits)

    _validate(decoded, limits)
    return decoded


# ----------------------------------------------------------------------------- soundfile


def _decode_with_soundfile(data: bytes, limits: AudioLimits) -> DecodedAudio:
    try:
        f = sf.SoundFile(io.BytesIO(data))
    except (sf.LibsndfileError, sf.SoundFileError, RuntimeError, TypeError) as exc:
        raise _NotHandledError from exc

    with f:
        sample_rate = int(f.samplerate)
        channels = int(f.channels)
        _check_stream_params(sample_rate, channels, limits)
        frame_limit = math.ceil(limits.max_duration_sec * sample_rate) + 1
        chunks: list[np.ndarray] = []
        try:
            for block in f.blocks(
                blocksize=max(sample_rate, 1024),
                frames=frame_limit,
                dtype="float32",
                always_2d=True,
            ):
                chunks.append(block.mean(axis=1, dtype=np.float32))
        except (sf.LibsndfileError, sf.SoundFileError, RuntimeError) as exc:
            raise _NotHandledError from exc
        container = str(f.format).lower()
        codec = str(f.subtype)

    waveform = np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.float32)
    return DecodedAudio(
        waveform=np.ascontiguousarray(waveform, dtype=np.float32),
        sample_rate=sample_rate,
        channels=channels,
        duration_sec=waveform.shape[0] / sample_rate,
        container=container,
        codec=codec,
        decoder="soundfile",
    )


# ----------------------------------------------------------------------------- ffmpeg


def _ffmpeg_binaries() -> tuple[str, str]:
    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        raise AudioNotDecodableError("Unsupported audio format (FFmpeg is not available).")
    return ffmpeg, ffprobe


def _decode_with_ffmpeg(data: bytes, limits: AudioLimits) -> DecodedAudio:
    ffmpeg, ffprobe = _ffmpeg_binaries()
    hardening = ["-protocol_whitelist", "file", "-format_whitelist", FFMPEG_FORMAT_WHITELIST]

    with tempfile.TemporaryDirectory(prefix="myoscope-audio-") as tmp:
        path = Path(tmp) / "input"
        path.write_bytes(data)

        probe = _run(
            [
                ffprobe,
                "-v",
                "error",
                *hardening,
                "-select_streams",
                "a:0",
                "-show_entries",
                "stream=codec_name,sample_rate,channels:format=format_name",
                "-of",
                "json",
                str(path),
            ]
        )
        try:
            info = json.loads(probe)
            stream = info["streams"][0]
            sample_rate = int(stream["sample_rate"])
            channels = int(stream["channels"])
            codec = str(stream.get("codec_name", "unknown"))
            container = str(info.get("format", {}).get("format_name", "unknown"))
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise AudioNotDecodableError(
                "The file does not contain a readable audio stream."
            ) from exc

        _check_stream_params(sample_rate, channels, limits)
        # Equal-weight mix-down, identical to the soundfile path.
        weight = 1.0 / channels
        pan = "pan=mono|c0=" + "+".join(f"{weight:.10f}*c{i}" for i in range(channels))
        raw = _run(
            [
                ffmpeg,
                "-nostdin",
                "-v",
                "error",
                *hardening,
                "-i",
                str(path),
                "-map",
                "0:a:0",
                "-vn",
                "-sn",
                "-dn",
                "-t",
                f"{limits.max_duration_sec + 1:.3f}",
                "-af",
                pan,
                "-ar",
                str(sample_rate),
                "-f",
                "f32le",
                "-acodec",
                "pcm_f32le",
                "pipe:1",
            ],
            binary=True,
        )

    usable = len(raw) - len(raw) % 4
    waveform = np.frombuffer(raw[:usable], dtype="<f4").astype(np.float32)
    return DecodedAudio(
        waveform=np.ascontiguousarray(waveform),
        sample_rate=sample_rate,
        channels=channels,
        duration_sec=waveform.shape[0] / sample_rate,
        container=container,
        codec=codec,
        decoder="ffmpeg",
    )


def _run(cmd: list[str], *, binary: bool = False) -> str | bytes:
    try:
        proc = subprocess.run(  # noqa: S603 - fixed argv, no shell; input is a private temp file
            cmd, capture_output=True, timeout=FFMPEG_TIMEOUT_SEC, check=False
        )
    except subprocess.TimeoutExpired as exc:
        raise AudioNotDecodableError("Decoding the audio took too long.") from exc
    if proc.returncode != 0:
        # stderr may echo file metadata; it is deliberately not propagated.
        raise AudioNotDecodableError("The file is not a supported audio file or is corrupted.")
    return proc.stdout if binary else proc.stdout.decode("utf-8", errors="replace")


# ----------------------------------------------------------------------------- validation


def _check_stream_params(sample_rate: int, channels: int, limits: AudioLimits) -> None:
    if not limits.min_sample_rate <= sample_rate <= limits.max_sample_rate:
        raise AudioUnsupportedError(
            f"Sample rate {sample_rate} Hz is outside the supported range "
            f"{limits.min_sample_rate}-{limits.max_sample_rate} Hz."
        )
    if not 1 <= channels <= MAX_CHANNELS:
        raise AudioUnsupportedError(f"Unsupported channel count: {channels}.")


def _validate(decoded: DecodedAudio, limits: AudioLimits) -> None:
    if decoded.waveform.shape[0] == 0:
        raise AudioNotDecodableError("The file contains no audio samples.")
    if not np.isfinite(decoded.waveform).all():
        raise AudioUnsupportedError("The audio contains invalid (non-finite) sample values.")
    if decoded.duration_sec < limits.min_duration_sec:
        raise AudioTooShortError(
            f"The recording is {decoded.duration_sec:.1f} s long; "
            f"at least {limits.min_duration_sec:g} s is required."
        )
    if decoded.duration_sec > limits.max_duration_sec:
        raise AudioTooLongError(
            f"The recording is longer than the {limits.max_duration_sec:g} s limit."
        )
