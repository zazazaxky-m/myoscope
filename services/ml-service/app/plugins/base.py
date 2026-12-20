"""The model plugin contract.

A plugin owns everything model-specific: where its weights come from, its preprocessing
(resampling, features, windowing), its label mapping onto Myoscope label codes, and its
license. The service only decodes audio to a mono waveform and calls ``predict``.
"""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import ClassVar

import numpy as np

from ..windowing import aggregate

LABEL_CODE_RE = re.compile(r"^[a-z][a-z0-9_]{1,63}$")
PLUGIN_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9.-]{1,63}$")


@dataclass(frozen=True)
class WindowResult:
    index: int
    start_sec: float
    end_sec: float
    label: str
    probabilities: dict[str, float]


@dataclass(frozen=True)
class PredictionResult:
    label: str
    probabilities: dict[str, float]
    windows: list[WindowResult]


@dataclass(frozen=True)
class ModelSource:
    """Where the weights come from (shown in /v1/models, stored with each prediction)."""

    kind: str
    repo_id: str
    revision: str
    url: str


@dataclass(frozen=True)
class PluginContext:
    model_dir: Path
    allow_download: bool = True


@dataclass
class ModelPlugin(ABC):
    """Base class for every model plugin. Subclasses set the class attributes below."""

    name: ClassVar[str]
    version: ClassVar[str]
    labels: ClassVar[tuple[str, ...]]
    """Myoscope label codes this plugin can output, in a fixed order."""
    license: ClassVar[str]
    """SPDX identifier of the weights' license."""
    commercial_use_allowed: ClassVar[bool]
    sample_rate: ClassVar[int]
    """Sample rate the model expects; ``predict`` resamples to it."""
    description: ClassVar[str] = ""
    source: ClassVar[ModelSource | None] = None

    context: PluginContext
    _loaded: bool = field(default=False, init=False)

    def __post_init__(self) -> None:  # noqa: B027 - optional hook, not abstract
        """Subclasses override this to initialise their own attributes."""

    # -- contract ---------------------------------------------------------------------------

    @abstractmethod
    def load(self) -> None:
        """Fetch (if needed), verify and load the weights. Called once, off the event loop."""

    @abstractmethod
    def predict(self, waveform: np.ndarray, sr: int) -> PredictionResult:
        """Classify a mono float32 waveform recorded at ``sr`` Hz."""

    @property
    @abstractmethod
    def window_sec(self) -> float:
        """Length of one model window in seconds."""

    # -- helpers ----------------------------------------------------------------------------

    @property
    def revision(self) -> str | None:
        return self.source.revision if self.source else None

    @property
    def loaded(self) -> bool:
        return self._loaded

    def build_result(
        self, window_probs: np.ndarray, spans_sec: Sequence[tuple[float, float]]
    ) -> PredictionResult:
        """Turn per-window probabilities (columns ordered like ``labels``) into a result."""
        labels = self.labels
        label, mean = aggregate(window_probs, labels)
        windows = [
            WindowResult(
                index=i,
                start_sec=round(start, 4),
                end_sec=round(end, 4),
                label=labels[int(np.argmax(row))],
                probabilities=_as_dict(labels, row),
            )
            for i, ((start, end), row) in enumerate(zip(spans_sec, window_probs, strict=True))
        ]
        return PredictionResult(label=label, probabilities=_as_dict(labels, mean), windows=windows)

    @classmethod
    def validate_class(cls) -> None:
        """Static checks run when the plugin is registered."""
        for attr in (
            "name",
            "version",
            "labels",
            "license",
            "commercial_use_allowed",
            "sample_rate",
        ):
            if not hasattr(cls, attr):
                raise TypeError(f"Plugin {cls.__name__} is missing class attribute '{attr}'")
        if not PLUGIN_NAME_RE.match(cls.name):
            raise ValueError(f"Invalid plugin name: {cls.name!r}")
        if not cls.labels or len(set(cls.labels)) != len(cls.labels):
            raise ValueError(f"Plugin {cls.name}: labels must be non-empty and unique")
        for code in cls.labels:
            if not LABEL_CODE_RE.match(code):
                raise ValueError(f"Plugin {cls.name}: invalid label code {code!r}")
        if not cls.license:
            raise ValueError(f"Plugin {cls.name}: license is required")
        if cls.sample_rate <= 0:
            raise ValueError(f"Plugin {cls.name}: sample_rate must be positive")


def _as_dict(labels: Sequence[str], values: np.ndarray) -> dict[str, float]:
    return {label: round(float(v), 6) for label, v in zip(labels, values, strict=True)}
