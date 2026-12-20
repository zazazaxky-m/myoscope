from __future__ import annotations

import io
import threading
from typing import ClassVar

import numpy as np
import soundfile as sf

from app.audio import resample
from app.plugins.base import ModelPlugin, PredictionResult
from app.windowing import compute_windows

# --------------------------------------------------------------------------- audio helpers


def tone(duration: float, sr: int, freq: float = 60.0, amp: float = 0.5) -> np.ndarray:
    t = np.arange(round(duration * sr)) / sr
    return (amp * np.sin(2 * np.pi * freq * t)).astype(np.float32)


def encode(
    samples: np.ndarray, sr: int, *, fmt: str = "WAV", subtype: str | None = "PCM_16"
) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, samples, sr, format=fmt, subtype=subtype)
    return buf.getvalue()


def wav_bytes(duration: float, sr: int, **kwargs: object) -> bytes:
    return encode(tone(duration, sr), sr, **kwargs)  # type: ignore[arg-type]


# --------------------------------------------------------------------------- test plugins


class FakePlugin(ModelPlugin):
    """Deterministic stand-in for a real model: loudness decides the label."""

    name: ClassVar[str] = "fake-v1"
    version: ClassVar[str] = "0.0.1"
    labels: ClassVar[tuple[str, ...]] = ("normal", "abnormal", "poor_quality")
    license: ClassVar[str] = "MIT"
    commercial_use_allowed: ClassVar[bool] = True
    sample_rate: ClassVar[int] = 8_000
    description: ClassVar[str] = "test plugin"

    @property
    def window_sec(self) -> float:
        return 2.0

    def load(self) -> None:
        self._loaded = True

    def predict(self, waveform: np.ndarray, sr: int) -> PredictionResult:
        x = resample(waveform, sr, self.sample_rate)
        spans = compute_windows(x.shape[0], int(self.window_sec * self.sample_rate))
        rows = []
        for start, end in spans:
            rms = float(np.sqrt(np.mean(np.square(x[start:end]))))
            if rms < 0.01:
                rows.append([0.1, 0.1, 0.8])
            elif rms < 0.5:
                rows.append([0.7, 0.2, 0.1])
            else:
                rows.append([0.2, 0.7, 0.1])
        spans_sec = [(s / self.sample_rate, e / self.sample_rate) for s, e in spans]
        return self.build_result(np.asarray(rows), spans_sec)


class NonCommercialPlugin(FakePlugin):
    name: ClassVar[str] = "noncommercial-v1"
    license: ClassVar[str] = "CC-BY-NC-4.0"
    commercial_use_allowed: ClassVar[bool] = False


class FailingPlugin(FakePlugin):
    name: ClassVar[str] = "failing-v1"

    def load(self) -> None:
        raise RuntimeError("weights corrupted")


class GatedPlugin(FakePlugin):
    """Loading blocks until the test releases ``gate``."""

    name: ClassVar[str] = "gated-v1"
    gate: ClassVar[threading.Event] = threading.Event()

    def load(self) -> None:
        self.gate.wait(timeout=10)
        self._loaded = True
