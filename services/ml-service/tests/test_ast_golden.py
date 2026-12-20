"""Golden test for ``ast-heart-sounds-v1`` with the real weights.

The expected values in ``tests/golden/ast-heart-sounds-v1.json`` were recorded from this
implementation (``scripts/update_golden.py``). The test guards against unintended changes in
decoding, resampling, windowing, feature extraction, label mapping and library upgrades.
It says nothing about clinical accuracy: the input is synthetic, not a heart recording.

Run with ``RUN_MODEL_TESTS=1`` (downloads ~345 MB into MODEL_DIR the first time).
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from app.audio import decode_audio
from app.plugins import PluginContext
from app.plugins.ast_heart_sounds import AstHeartSoundsV1

pytestmark = pytest.mark.model

HERE = Path(__file__).parent
FIXTURE = HERE / "fixtures" / "synthetic" / "heart_like_4khz_12s.wav"
GOLDEN = HERE / "golden" / "ast-heart-sounds-v1.json"
ATOL = 1e-4


@pytest.fixture(scope="module")
def plugin() -> AstHeartSoundsV1:
    model_dir = Path(os.environ.get("MODEL_DIR", "/models"))
    p = AstHeartSoundsV1(context=PluginContext(model_dir=model_dir, allow_download=True))
    p.load()
    return p


def test_golden_output_is_stable(plugin: AstHeartSoundsV1) -> None:
    golden = json.loads(GOLDEN.read_text())
    decoded = decode_audio(FIXTURE.read_bytes())
    result = plugin.predict(decoded.waveform, decoded.sample_rate)

    assert result.label == golden["label"]
    assert list(result.probabilities) == ["normal", "abnormal", "poor_quality"]
    for k, v in golden["probabilities"].items():
        assert result.probabilities[k] == pytest.approx(v, abs=ATOL), k
    assert len(result.windows) == len(golden["windows"])
    for got, exp in zip(result.windows, golden["windows"], strict=True):
        assert got.start_sec == pytest.approx(exp["start_sec"])
        assert got.end_sec == pytest.approx(exp["end_sec"])
        assert got.label == exp["label"]
        for k, v in exp["probabilities"].items():
            assert got.probabilities[k] == pytest.approx(v, abs=ATOL), (got.index, k)


def test_same_input_gives_same_output(plugin: AstHeartSoundsV1) -> None:
    decoded = decode_audio(FIXTURE.read_bytes())
    a = plugin.predict(decoded.waveform, decoded.sample_rate)
    b = plugin.predict(decoded.waveform, decoded.sample_rate)
    assert a == b


def test_probabilities_are_a_distribution(plugin: AstHeartSoundsV1) -> None:
    decoded = decode_audio(FIXTURE.read_bytes())
    result = plugin.predict(decoded.waveform, decoded.sample_rate)
    assert sum(result.probabilities.values()) == pytest.approx(1.0, abs=1e-5)
    for w in result.windows:
        assert sum(w.probabilities.values()) == pytest.approx(1.0, abs=1e-5)


def test_window_length_matches_feature_extractor(plugin: AstHeartSoundsV1) -> None:
    """One window must produce exactly 1024 feature frames: no padding, no truncation."""
    import numpy as np

    extractor = plugin._extractor
    n = plugin._window_samples
    assert n == 164_080
    rng = np.random.default_rng(0)
    full = extractor(
        rng.normal(0, 0.1, n).astype("float32"), sampling_rate=16000, return_tensors="np"
    )["input_values"][0]
    short = extractor(
        rng.normal(0, 0.1, n - 160).astype("float32"), sampling_rate=16000, return_tensors="np"
    )["input_values"][0]
    padding_row = (0.0 - extractor.mean) / (extractor.std * 2)
    assert full.shape == (1024, 128)
    assert not np.allclose(full[-1], padding_row)  # last frame holds real audio
    assert np.allclose(short[-1], padding_row)  # one hop shorter -> last frame is padding
