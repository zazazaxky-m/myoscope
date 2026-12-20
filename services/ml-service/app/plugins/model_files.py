"""Fetch model files from a pinned Hugging Face revision and verify their SHA-256."""

from __future__ import annotations

import hashlib
import logging
import os
import shutil
from collections.abc import Mapping
from pathlib import Path

from filelock import FileLock

logger = logging.getLogger(__name__)


class ModelFilesError(Exception):
    pass


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _download(repo_id: str, filename: str, revision: str, staging: Path) -> Path:
    from huggingface_hub import hf_hub_download

    return Path(
        hf_hub_download(repo_id=repo_id, filename=filename, revision=revision, local_dir=staging)
    )


def _missing_or_invalid(files: Mapping[str, str], target_dir: Path) -> list[str]:
    bad = []
    for filename, expected in files.items():
        path = target_dir / filename
        if not path.is_file() or sha256_of(path) != expected:
            bad.append(filename)
    return bad


def ensure_model_files(
    *,
    repo_id: str,
    revision: str,
    files: Mapping[str, str],
    target_dir: Path,
    allow_download: bool,
) -> Path:
    """Make sure ``target_dir`` holds every file in ``files`` with the expected SHA-256.

    Every file is verified on each start. Missing or corrupted files are downloaded from
    ``revision`` (a full commit SHA) into a staging directory, verified, then atomically moved
    into place. A file lock prevents two replicas sharing the volume from downloading at the
    same time. When everything is already valid nothing is written, so a pre-populated,
    read-only volume works (with ``MODEL_AUTO_DOWNLOAD=false``).
    """
    if len(revision) != 40:
        raise ModelFilesError("revision must be a full 40-character commit SHA")

    if not _missing_or_invalid(files, target_dir):
        return target_dir
    if not allow_download:
        raise ModelFilesError(
            f"Model files {_missing_or_invalid(files, target_dir)} are missing or corrupted "
            "and MODEL_AUTO_DOWNLOAD is disabled"
        )

    target_dir.mkdir(parents=True, exist_ok=True)
    with FileLock(str(target_dir / ".download.lock")):
        # Another replica may have finished the download while we waited for the lock.
        for filename in _missing_or_invalid(files, target_dir):
            expected = files[filename]
            final = target_dir / filename
            if final.exists():
                logger.warning("model_file_checksum_mismatch", extra={"file": filename})
                final.unlink()
            staging = target_dir / ".staging"
            shutil.rmtree(staging, ignore_errors=True)
            try:
                logger.info("model_file_download_started", extra={"file": filename})
                downloaded = _download(repo_id, filename, revision, staging)
                actual = sha256_of(downloaded)
                if actual != expected:
                    raise ModelFilesError(
                        f"Checksum mismatch for '{filename}': expected {expected}, got {actual}"
                    )
                os.replace(downloaded, final)
                logger.info("model_file_download_finished", extra={"file": filename})
            finally:
                shutil.rmtree(staging, ignore_errors=True)
    return target_dir
