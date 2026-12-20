from __future__ import annotations

import numpy as np
import pytest

from app.audio import resample
from app.windowing import aggregate, compute_windows
from tests.helpers import tone


def peak_freq(x: np.ndarray, sr: int) -> float:
    spectrum = np.abs(np.fft.rfft(x * np.hanning(len(x))))
    return float(np.fft.rfftfreq(len(x), 1 / sr)[np.argmax(spectrum)])


# --------------------------------------------------------------------------- resample


@pytest.mark.parametrize("orig_sr", [1000, 2000, 4000, 8000, 11025, 22050, 44100, 48000, 96000])
def test_resample_to_16k_keeps_length_and_frequency(orig_sr: int) -> None:
    freq = min(100.0, orig_sr / 10)
    x = tone(5.0, orig_sr, freq=freq)
    y = resample(x, orig_sr, 16000)
    assert y.dtype == np.float32
    assert len(y) == pytest.approx(5.0 * 16000, abs=2)
    assert peak_freq(y, 16000) == pytest.approx(freq, abs=0.5)
    # amplitude preserved (ignore filter edges)
    assert np.max(np.abs(y[1000:-1000])) == pytest.approx(0.5, abs=0.02)


def test_resample_same_rate_is_identity() -> None:
    x = tone(1.0, 16000)
    np.testing.assert_array_equal(resample(x, 16000, 16000), x)


def test_downsampling_removes_content_above_new_nyquist() -> None:
    x = tone(2.0, 48000, freq=10_000)  # above 8 kHz Nyquist of 16 kHz
    y = resample(x, 48000, 16000)
    assert np.sqrt(np.mean(y[2000:-2000] ** 2)) < 1e-3


def test_resample_rejects_bad_rates() -> None:
    with pytest.raises(ValueError):
        resample(tone(1.0, 8000), 0, 16000)


# --------------------------------------------------------------------------- windows


def test_short_recording_is_one_window() -> None:
    assert compute_windows(5, 10) == [(0, 5)]
    assert compute_windows(10, 10) == [(0, 10)]


def test_one_sample_over_window_gives_two_overlapping_windows() -> None:
    assert compute_windows(11, 10) == [(0, 10), (1, 11)]


def test_exact_multiple_has_no_overlap() -> None:
    assert compute_windows(30, 10) == [(0, 10), (10, 20), (20, 30)]


def test_last_window_is_shifted_back_to_end_of_recording() -> None:
    windows = compute_windows(25, 10)
    assert windows == [(0, 10), (10, 20), (15, 25)]
    assert all(end - start == 10 for start, end in windows)


@pytest.mark.parametrize("n", [1, 999, 164_080, 164_081, 1_920_000])
def test_windows_cover_every_sample(n: int) -> None:
    w = 164_080  # AST window at 16 kHz
    covered = np.zeros(n, dtype=bool)
    for start, end in compute_windows(n, w):
        assert 0 <= start < end <= n
        assert end - start == min(n, w)
        covered[start:end] = True
    assert covered.all()


def test_windows_reject_bad_input() -> None:
    with pytest.raises(ValueError):
        compute_windows(0, 10)
    with pytest.raises(ValueError):
        compute_windows(10, 0)


# --------------------------------------------------------------------------- aggregation


def test_aggregate_averages_windows() -> None:
    probs = np.array([[0.9, 0.05, 0.05], [0.2, 0.7, 0.1]])
    label, mean = aggregate(probs, ("normal", "abnormal", "poor_quality"))
    np.testing.assert_allclose(mean, [0.55, 0.375, 0.075])
    assert label == "normal"


def test_aggregate_tie_breaks_on_label_order() -> None:
    label, _ = aggregate(np.array([[0.5, 0.5, 0.0]]), ("normal", "abnormal", "poor_quality"))
    assert label == "normal"


def test_aggregate_shape_checks() -> None:
    with pytest.raises(ValueError):
        aggregate(np.zeros((1, 2)), ("a", "b", "c"))
    with pytest.raises(ValueError):
        aggregate(np.zeros((0, 3)), ("a", "b", "c"))
