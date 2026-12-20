from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from .audio import AudioLimits


class Settings(BaseSettings):
    """ml-service configuration. Every field maps to an environment variable of the same name."""

    model_config = SettingsConfigDict(case_sensitive=False, protected_namespaces=())

    active_model: str = Field(
        default="ast-heart-sounds-v1", description="Name of the registered plugin to load."
    )
    deployment_purpose: Literal["research", "commercial"] = Field(
        default="research",
        description="'commercial' refuses plugins whose license forbids commercial use.",
    )
    model_dir: Path = Field(default=Path("/models"), description="Volume holding model weights.")
    model_auto_download: bool = Field(
        default=True, description="Download missing weights from the pinned revision on start."
    )
    ml_max_concurrency: int = Field(default=1, ge=1, le=16)
    torch_num_threads: int = Field(
        default=0, ge=0, le=256, description="0 keeps PyTorch's default (one per physical core)."
    )
    audio_max_bytes: int = Field(default=20 * 1024 * 1024, ge=1)
    audio_min_duration_sec: float = Field(default=3.0, gt=0)
    audio_max_duration_sec: float = Field(default=120.0, gt=0)
    log_level: str = "INFO"

    def audio_limits(self) -> AudioLimits:
        return AudioLimits(
            max_bytes=self.audio_max_bytes,
            min_duration_sec=self.audio_min_duration_sec,
            max_duration_sec=self.audio_max_duration_sec,
        )
