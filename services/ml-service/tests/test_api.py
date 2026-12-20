"""HTTP API tests with deterministic fake plugins (no model weights needed)."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.plugins import ModelRegistry
from app.runtime import ModelState
from tests.helpers import FailingPlugin, FakePlugin, GatedPlugin, encode, tone, wav_bytes


def make_client(tmp_path: Path, plugin_cls: type = FakePlugin, **overrides: object) -> TestClient:
    registry = ModelRegistry()
    registry.register(plugin_cls)
    settings = Settings(
        active_model=plugin_cls.name,
        model_dir=tmp_path,
        model_auto_download=False,
        **overrides,  # type: ignore[arg-type]
    )
    return TestClient(create_app(settings, registry))


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with make_client(tmp_path) as c:
        assert c.app.state.runtime.wait(5) is ModelState.READY
        yield c


def upload(client: TestClient, data: bytes, filename: str = "rec.wav", **headers: str):
    return client.post(
        "/v1/predict", files={"file": (filename, data, "audio/wav")}, headers=headers
    )


# --------------------------------------------------------------------------- health


def test_health(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_ready_when_loaded(client: TestClient) -> None:
    r = client.get("/ready")
    assert r.status_code == 200
    assert r.json() == {"status": "ready", "model": "fake-v1"}


def test_ready_is_503_while_loading_then_200(tmp_path: Path) -> None:
    GatedPlugin.gate.clear()
    with make_client(tmp_path, GatedPlugin) as c:
        assert c.get("/health").status_code == 200
        r = c.get("/ready")
        assert r.status_code == 503
        assert r.json()["status"] == "loading"
        r = upload(c, wav_bytes(4.0, 8000))
        assert r.status_code == 503
        assert r.json()["code"] == "model_not_ready"
        assert r.headers["retry-after"] == "10"
        GatedPlugin.gate.set()
        assert c.app.state.runtime.wait(5) is ModelState.READY
        assert c.get("/ready").status_code == 200


def test_failed_load_is_reported(tmp_path: Path) -> None:
    with make_client(tmp_path, FailingPlugin) as c:
        assert c.app.state.runtime.wait(5) is ModelState.FAILED
        assert c.get("/ready").json()["status"] == "failed"
        r = upload(c, wav_bytes(4.0, 8000))
        assert r.status_code == 503
        assert "failed to load" in r.json()["detail"]


# --------------------------------------------------------------------------- models


def test_models_lists_active_plugin(client: TestClient) -> None:
    body = client.get("/v1/models").json()
    assert body["active_model"] == "fake-v1"
    assert body["deployment_purpose"] == "research"
    [model] = body["models"]
    assert model["labels"] == ["normal", "abnormal", "poor_quality"]
    assert model["active"] is True
    assert model["state"] == "ready"
    assert model["license"] == "MIT"
    assert model["window_sec"] == 2.0


# --------------------------------------------------------------------------- predict


def test_predict_returns_structured_result(client: TestClient) -> None:
    r = upload(client, wav_bytes(5.0, 4000))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["label"] == "normal"
    assert set(body["probabilities"]) == {"normal", "abnormal", "poor_quality"}
    assert sum(body["probabilities"].values()) == pytest.approx(1.0, abs=1e-5)
    assert body["model_name"] == "fake-v1"
    assert body["model_version"] == "0.0.1"
    assert body["audio"] == {
        "duration_sec": 5.0,
        "sample_rate_hz": 4000,
        "channels": 1,
        "container": "wav",
        "codec": "PCM_16",
    }
    # 5 s with 2 s windows -> 3 windows, last one ends at 5 s
    assert [(w["start_sec"], w["end_sec"]) for w in body["windows"]] == [
        (0.0, 2.0),
        (2.0, 4.0),
        (3.0, 5.0),
    ]
    assert isinstance(body["inference_ms"], int)


def test_predict_averages_windows(client: TestClient) -> None:
    sr = 8000
    loud = tone(4.0, sr, amp=0.9)  # windows 1-2 -> abnormal
    quiet = np.zeros(2 * sr, dtype=np.float32)  # window 3 -> poor_quality
    r = upload(client, encode(np.concatenate([loud, quiet]), sr))
    body = r.json()
    assert [w["label"] for w in body["windows"]] == ["abnormal", "abnormal", "poor_quality"]
    assert body["probabilities"]["abnormal"] == pytest.approx((0.7 + 0.7 + 0.1) / 3, abs=1e-6)
    assert body["label"] == "abnormal"


def test_filename_and_content_type_are_ignored(client: TestClient) -> None:
    r = client.post(
        "/v1/predict",
        files={"file": ("photo.jpg", wav_bytes(4.0, 8000), "image/jpeg")},
    )
    assert r.status_code == 200


@pytest.mark.parametrize(
    "payload, code",
    [
        (b"not audio at all" * 100, "audio_not_decodable"),
        (wav_bytes(1.5, 8000), "audio_too_short"),
        (wav_bytes(121.0, 1000), "audio_too_long"),
    ],
)
def test_predict_rejects_bad_audio(client: TestClient, payload: bytes, code: str) -> None:
    r = upload(client, payload)
    assert r.status_code == 422
    assert r.headers["content-type"].startswith("application/problem+json")
    body = r.json()
    assert body["code"] == code
    assert body["type"] == f"urn:myoscope:problem:{code}"
    assert body["status"] == 422


def test_empty_file(client: TestClient) -> None:
    r = upload(client, b"")
    assert r.status_code == 422
    assert r.json()["code"] == "audio_empty"


def test_predict_rejects_too_large(tmp_path: Path) -> None:
    data = wav_bytes(5.0, 8000)
    with make_client(tmp_path, audio_max_bytes=len(data) - 1) as c:
        c.app.state.runtime.wait(5)
        r = upload(c, data)
    assert r.status_code == 413
    assert r.json()["code"] == "file_too_large"


def test_missing_file_field(client: TestClient) -> None:
    r = client.post("/v1/predict", data={"other": "x"})
    assert r.status_code == 422
    assert r.json()["code"] == "validation_error"


def test_unknown_route_is_problem_json(client: TestClient) -> None:
    r = client.get("/v1/nope")
    assert r.status_code == 404
    assert r.json()["code"] == "not_found"


# --------------------------------------------------------------------------- request id & logs


def test_request_id_is_propagated(client: TestClient) -> None:
    r = client.get("/health", headers={"X-Request-ID": "abc-123"})
    assert r.headers["x-request-id"] == "abc-123"
    generated = client.get("/health").headers["x-request-id"]
    assert len(generated) == 36


def test_logs_do_not_contain_file_name_or_audio(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    upload(client, wav_bytes(4.0, 8000), filename="budi-santoso-rekaman.wav")
    upload(client, b"junk" * 100, filename="siti-aminah.wav")
    text = "\n".join(f"{r.getMessage()} {r.__dict__}" for r in caplog.records)
    assert "budi" not in text.lower()
    assert "siti" not in text.lower()
    assert "RIFF" not in text
    assert any(r.getMessage() == "prediction" for r in caplog.records)


def test_openapi_documents_examples(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    predict = spec["paths"]["/v1/predict"]["post"]
    assert {"200", "413", "422", "503"} <= set(predict["responses"])
    assert spec["components"]["schemas"]["PredictOut"]["examples"]
