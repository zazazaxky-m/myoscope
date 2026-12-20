"""Split a recording into model-sized windows and aggregate per-window probabilities."""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np


def compute_windows(n_samples: int, window_samples: int) -> list[tuple[int, int]]:
    """Return ``(start, end)`` sample ranges covering the whole recording.

    * ``n_samples <= window_samples``: one window (the model pads it).
    * Longer: ``ceil(n / W)`` consecutive windows of exactly ``W`` samples. The last window
      is shifted back so it ends at the last sample: no padding, small overlap with the
      previous window, and no audio is left out.
    """
    if n_samples <= 0:
        raise ValueError("n_samples must be positive")
    if window_samples <= 0:
        raise ValueError("window_samples must be positive")
    if n_samples <= window_samples:
        return [(0, n_samples)]
    count = math.ceil(n_samples / window_samples)
    windows = [(i * window_samples, (i + 1) * window_samples) for i in range(count - 1)]
    windows.append((n_samples - window_samples, n_samples))
    return windows


def aggregate(window_probs: np.ndarray, labels: Sequence[str]) -> tuple[str, np.ndarray]:
    """Mean of window probabilities and its argmax label.

    Ties resolve to the label listed first in ``labels`` (deterministic).
    """
    if window_probs.ndim != 2 or window_probs.shape[1] != len(labels):
        raise ValueError("window_probs must have shape (n_windows, n_labels)")
    if window_probs.shape[0] == 0:
        raise ValueError("at least one window is required")
    mean = window_probs.astype(np.float64).mean(axis=0)
    return labels[int(np.argmax(mean))], mean
