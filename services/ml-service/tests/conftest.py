from __future__ import annotations

import os
from pathlib import Path

import pytest

from app.plugins.base import PluginContext

FIXTURES = Path(__file__).parent / "fixtures"


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    if os.environ.get("RUN_MODEL_TESTS") == "1":
        return
    skip = pytest.mark.skip(reason="needs model weights; set RUN_MODEL_TESTS=1")
    for item in items:
        if item.get_closest_marker("model") is not None:
            item.add_marker(skip)


@pytest.fixture
def plugin_context(tmp_path: Path) -> PluginContext:
    return PluginContext(model_dir=tmp_path / "models", allow_download=False)
