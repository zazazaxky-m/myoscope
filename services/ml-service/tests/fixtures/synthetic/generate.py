"""Generate the synthetic heart-like fixture used by the golden test and the smoke test.

It is NOT a real heart recording and contains no patient data: two damped low-frequency
bursts ("S1" and "S2") repeating at 72 bpm, plus a little noise, at 4 kHz (a typical
digital-stethoscope rate, so the resampling path is exercised).

    python tests/fixtures/synthetic/generate.py
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import soundfile as sf

SR = 4000
DURATION = 12.0
BPM = 72
SEED = 20261220


def burst(t: np.ndarray, freq: float, decay: float) -> np.ndarray:
    return np.sin(2 * np.pi * freq * t) * np.exp(-t / decay)


def heart_like(duration: float = DURATION, sr: int = SR, seed: int = SEED) -> np.ndarray:
    n = int(duration * sr)
    x = np.zeros(n, dtype=np.float64)
    period = 60.0 / BPM
    s1_t = np.arange(int(0.10 * sr)) / sr
    s2_t = np.arange(int(0.08 * sr)) / sr
    s1 = burst(s1_t, 45, 0.025) + 0.5 * burst(s1_t, 90, 0.02)
    s2 = 0.7 * burst(s2_t, 70, 0.018)
    beat = 0.1
    while beat < duration:
        for wave, offset in ((s1, 0.0), (s2, 0.30)):
            start = int((beat + offset) * sr)
            end = min(n, start + len(wave))
            if start < n:
                x[start:end] += wave[: end - start]
        beat += period
    x += np.random.default_rng(seed).normal(0, 0.01, n)
    return (0.8 * x / np.max(np.abs(x))).astype(np.float32)


if __name__ == "__main__":
    out = Path(__file__).with_name("heart_like_4khz_12s.wav")
    sf.write(out, heart_like(), SR, subtype="PCM_16")
    print(out)
