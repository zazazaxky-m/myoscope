"""Holds the active plugin and its loading state. The model is loaded once, in a thread,
so ``/health`` answers immediately while ``/ready`` waits for the weights."""

from __future__ import annotations

import logging
import threading
import time
from enum import StrEnum

from .plugins import ModelPlugin

logger = logging.getLogger(__name__)


class ModelState(StrEnum):
    LOADING = "loading"
    READY = "ready"
    FAILED = "failed"


class ModelRuntime:
    def __init__(self, plugin: ModelPlugin) -> None:
        self.plugin = plugin
        self._state = ModelState.LOADING
        self._error: str | None = None
        self._thread: threading.Thread | None = None
        self.loaded_at: float | None = None

    @property
    def state(self) -> ModelState:
        return self._state

    @property
    def error(self) -> str | None:
        return self._error

    def start_loading(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._load, name="model-loader", daemon=True)
        self._thread.start()

    def wait(self, timeout: float | None = None) -> ModelState:
        if self._thread is not None:
            self._thread.join(timeout)
        return self._state

    def _load(self) -> None:
        try:
            self.plugin.load()
        except Exception as exc:
            # The message may be technical but contains no user data.
            self._error = f"{type(exc).__name__}: {exc}"
            self._state = ModelState.FAILED
            logger.exception("model_load_failed", extra={"model": self.plugin.name})
            return
        self.loaded_at = time.time()
        self._state = ModelState.READY
