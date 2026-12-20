from __future__ import annotations

import hashlib
from pathlib import Path
from typing import ClassVar

import pytest

from app.plugins import ModelRegistry, PluginContext, RegistryError, default_registry, model_files
from app.plugins.ast_heart_sounds import FILES_SHA256, LABEL_MAP, REVISION, AstHeartSoundsV1
from app.plugins.model_files import ModelFilesError, ensure_model_files
from tests.helpers import FakePlugin, NonCommercialPlugin

# --------------------------------------------------------------------------- registry


def test_default_registry_has_ast_plugin() -> None:
    registry = default_registry()
    assert registry.names() == ["ast-heart-sounds-v1"]
    cls = registry.get("ast-heart-sounds-v1")
    assert cls.labels == ("normal", "abnormal", "poor_quality")
    assert cls.license == "BSD-3-Clause"
    assert cls.sample_rate == 16000


def test_ast_label_mapping_matches_spec() -> None:
    assert LABEL_MAP == {"healthy": "normal", "unhealthy": "abnormal", "artifact": "poor_quality"}
    assert set(LABEL_MAP.values()) == set(AstHeartSoundsV1.labels)


def test_ast_revision_is_pinned_to_full_commit_sha() -> None:
    assert len(REVISION) == 40
    assert AstHeartSoundsV1.source.revision == REVISION
    assert set(FILES_SHA256) == {"config.json", "preprocessor_config.json", "model.safetensors"}


def test_ast_window_is_1024_frames() -> None:
    # 25 ms frame + 1023 hops of 10 ms at 16 kHz
    assert AstHeartSoundsV1(context=PluginContext(Path("/x"))).window_sec == pytest.approx(10.255)


def test_unknown_active_model(plugin_context: PluginContext) -> None:
    with pytest.raises(RegistryError, match="Unknown model 'nope'"):
        default_registry().create("nope", plugin_context, "research")


def test_duplicate_registration_is_refused() -> None:
    registry = ModelRegistry()
    registry.register(FakePlugin)
    with pytest.raises(RegistryError):
        registry.register(FakePlugin)


def test_noncommercial_model_allowed_for_research_only(plugin_context: PluginContext) -> None:
    registry = ModelRegistry()
    registry.register(NonCommercialPlugin)
    assert registry.create("noncommercial-v1", plugin_context, "research").name == (
        "noncommercial-v1"
    )
    with pytest.raises(RegistryError, match="does not allow commercial use"):
        registry.create("noncommercial-v1", plugin_context, "commercial")


@pytest.mark.parametrize(
    "attr, value",
    [
        ("labels", ("Normal",)),
        ("labels", ()),
        ("labels", ("a1", "a1")),
        ("name", "Bad Name"),
        ("license", ""),
        ("sample_rate", 0),
    ],
)
def test_invalid_plugin_definitions(attr: str, value: object) -> None:
    class Broken(FakePlugin):
        pass

    setattr(Broken, attr, value)
    with pytest.raises(ValueError):
        ModelRegistry().register(Broken)


def test_plugin_missing_attribute() -> None:
    from app.plugins.base import ModelPlugin

    class Incomplete(ModelPlugin):
        name: ClassVar[str] = "incomplete-v1"

        def load(self) -> None: ...
        def predict(self, waveform, sr): ...  # type: ignore[no-untyped-def]

        @property
        def window_sec(self) -> float:
            return 1.0

    with pytest.raises(TypeError, match="missing class attribute"):
        ModelRegistry().register(Incomplete)


# --------------------------------------------------------------------------- model files

SHA = "a" * 40


def sha(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


@pytest.fixture
def fake_hub(monkeypatch: pytest.MonkeyPatch) -> dict[str, bytes]:
    """Replace the Hugging Face download with an in-memory 'hub'."""
    hub: dict[str, bytes] = {}
    calls: list[str] = []

    def download(repo_id: str, filename: str, revision: str, staging: Path) -> Path:
        assert revision == SHA
        calls.append(filename)
        staging.mkdir(parents=True, exist_ok=True)
        path = staging / filename
        path.write_bytes(hub[filename])
        return path

    monkeypatch.setattr(model_files, "_download", download)
    hub["__calls__"] = calls  # type: ignore[assignment]
    return hub


def test_downloads_and_verifies(tmp_path: Path, fake_hub: dict) -> None:
    fake_hub["w.bin"] = b"weights"
    target = tmp_path / "m"
    ensure_model_files(
        repo_id="r",
        revision=SHA,
        files={"w.bin": sha(b"weights")},
        target_dir=target,
        allow_download=True,
    )
    assert (target / "w.bin").read_bytes() == b"weights"
    assert not (target / ".staging").exists()


def test_existing_valid_file_is_not_downloaded_again(tmp_path: Path, fake_hub: dict) -> None:
    target = tmp_path / "m"
    target.mkdir()
    (target / "w.bin").write_bytes(b"weights")
    ensure_model_files(
        repo_id="r",
        revision=SHA,
        files={"w.bin": sha(b"weights")},
        target_dir=target,
        allow_download=False,
    )
    assert fake_hub["__calls__"] == []


def test_checksum_mismatch_is_rejected(tmp_path: Path, fake_hub: dict) -> None:
    fake_hub["w.bin"] = b"tampered"
    target = tmp_path / "m"
    with pytest.raises(ModelFilesError, match="Checksum mismatch"):
        ensure_model_files(
            repo_id="r",
            revision=SHA,
            files={"w.bin": sha(b"weights")},
            target_dir=target,
            allow_download=True,
        )
    assert not (target / "w.bin").exists()


def test_corrupted_local_file_is_replaced(tmp_path: Path, fake_hub: dict) -> None:
    fake_hub["w.bin"] = b"weights"
    target = tmp_path / "m"
    target.mkdir()
    (target / "w.bin").write_bytes(b"bit rot")
    ensure_model_files(
        repo_id="r",
        revision=SHA,
        files={"w.bin": sha(b"weights")},
        target_dir=target,
        allow_download=True,
    )
    assert (target / "w.bin").read_bytes() == b"weights"


def test_missing_file_with_download_disabled(tmp_path: Path, fake_hub: dict) -> None:
    with pytest.raises(ModelFilesError, match="MODEL_AUTO_DOWNLOAD"):
        ensure_model_files(
            repo_id="r",
            revision=SHA,
            files={"w.bin": sha(b"x")},
            target_dir=tmp_path / "m",
            allow_download=False,
        )


def test_revision_must_be_full_sha(tmp_path: Path) -> None:
    with pytest.raises(ModelFilesError):
        ensure_model_files(
            repo_id="r", revision="main", files={}, target_dir=tmp_path, allow_download=True
        )


def test_valid_files_in_read_only_dir(tmp_path: Path, fake_hub: dict) -> None:
    target = tmp_path / "m"
    target.mkdir()
    (target / "w.bin").write_bytes(b"weights")
    target.chmod(0o555)
    try:
        ensure_model_files(
            repo_id="r",
            revision=SHA,
            files={"w.bin": sha(b"weights")},
            target_dir=target,
            allow_download=True,
        )
    finally:
        target.chmod(0o755)
    assert not (target / ".download.lock").exists()
