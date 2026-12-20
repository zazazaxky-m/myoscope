"""Response models. Examples here are what appears in the OpenAPI document."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

EXAMPLE_PROBS = {"normal": 0.912345, "abnormal": 0.061234, "poor_quality": 0.026421}


class WindowOut(BaseModel):
    index: int = Field(examples=[0])
    start_sec: float = Field(examples=[0.0])
    end_sec: float = Field(examples=[10.255])
    label: str = Field(examples=["normal"])
    probabilities: dict[str, float] = Field(examples=[EXAMPLE_PROBS])


class AudioInfoOut(BaseModel):
    duration_sec: float = Field(examples=[12.0])
    sample_rate_hz: int = Field(description="Sample rate of the uploaded file.", examples=[4000])
    channels: int = Field(examples=[1])
    container: str = Field(examples=["wav"])
    codec: str = Field(examples=["PCM_16"])


class PredictOut(BaseModel):
    model_config = ConfigDict(
        protected_namespaces=(),
        json_schema_extra={
            "examples": [
                {
                    "label": "normal",
                    "probabilities": EXAMPLE_PROBS,
                    "windows": [
                        {
                            "index": 0,
                            "start_sec": 0.0,
                            "end_sec": 10.255,
                            "label": "normal",
                            "probabilities": {
                                "normal": 0.93,
                                "abnormal": 0.05,
                                "poor_quality": 0.02,
                            },
                        },
                        {
                            "index": 1,
                            "start_sec": 1.745,
                            "end_sec": 12.0,
                            "label": "normal",
                            "probabilities": {
                                "normal": 0.894690,
                                "abnormal": 0.072468,
                                "poor_quality": 0.032842,
                            },
                        },
                    ],
                    "model_name": "ast-heart-sounds-v1",
                    "model_version": "1.0.0",
                    "model_revision": "0c01accfde3dc2423b50cec89a9480e93c40c030",
                    "inference_ms": 840,
                    "audio": {
                        "duration_sec": 12.0,
                        "sample_rate_hz": 4000,
                        "channels": 1,
                        "container": "wav",
                        "codec": "PCM_16",
                    },
                }
            ]
        },
    )

    label: str = Field(description="Myoscope label code with the highest mean probability.")
    probabilities: dict[str, float] = Field(
        description="Mean probability per label over all windows; sums to ~1."
    )
    windows: list[WindowOut] = Field(description="Per-window results, in time order.")
    model_name: str
    model_version: str
    model_revision: str | None = Field(description="Pinned weights revision, if any.")
    inference_ms: int = Field(description="Time spent in the model plugin (ms).")
    audio: AudioInfoOut


class ModelSourceOut(BaseModel):
    kind: str = Field(examples=["huggingface"])
    repo_id: str
    revision: str
    url: str


class ModelInfoOut(BaseModel):
    name: str = Field(examples=["ast-heart-sounds-v1"])
    version: str = Field(examples=["1.0.0"])
    labels: list[str] = Field(examples=[["normal", "abnormal", "poor_quality"]])
    license: str = Field(examples=["BSD-3-Clause"])
    commercial_use_allowed: bool
    sample_rate: int = Field(examples=[16000])
    description: str
    source: ModelSourceOut | None
    active: bool
    state: Literal["loading", "ready", "failed", "inactive"]
    window_sec: float | None = Field(default=None, examples=[10.255])


class ModelsOut(BaseModel):
    active_model: str = Field(examples=["ast-heart-sounds-v1"])
    deployment_purpose: Literal["research", "commercial"]
    models: list[ModelInfoOut]


class HealthOut(BaseModel):
    status: Literal["ok"] = "ok"


class ReadyOut(BaseModel):
    status: Literal["ready", "loading", "failed"]
    model: str


class ProblemOut(BaseModel):
    type: str = Field(examples=["urn:myoscope:problem:audio_too_short"])
    title: str = Field(examples=["Unprocessable Content"])
    status: int = Field(examples=[422])
    detail: str = Field(examples=["The recording is 1.5 s long; at least 3 s is required."])
    code: str = Field(examples=["audio_too_short"])
