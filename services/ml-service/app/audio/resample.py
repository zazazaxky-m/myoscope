"""Sample-rate conversion. Uploads arrive at any rate (2 kHz stethoscopes, 44.1/48 kHz phones)."""

from __future__ import annotations

import numpy as np
import soxr


def resample(waveform: np.ndarray, orig_sr: int, target_sr: int) -> np.ndarray:
    """Resample a mono float32 waveform with a high-quality polyphase filter (libsoxr 'HQ')."""
    if orig_sr <= 0 or target_sr <= 0:
        raise ValueError("Sample rates must be positive.")
    x = np.ascontiguousarray(waveform, dtype=np.float32)
    if orig_sr == target_sr:
        return x
    y = soxr.resample(x, orig_sr, target_sr, quality="HQ")
    return np.ascontiguousarray(y, dtype=np.float32)
