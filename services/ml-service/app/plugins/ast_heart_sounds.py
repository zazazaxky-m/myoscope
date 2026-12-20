"""Plugin ``ast-heart-sounds-v1``.

Audio Spectrogram Transformer fine-tuned on heart sounds:
https://huggingface.co/Vladimirlv/ast-finetuned-audioset-10-10-0.4593-heart-sounds

What it is NOT: it does not detect myocardial infarction (heart attack). It only tells
normal / abnormal heart sound / recording too noisy. Its training data is undocumented,
so its accuracy on Myoscope recordings is unknown.
"""

from __future__ import annotations

import logging
import time
import warnings
from typing import Any, ClassVar

import numpy as np

from ..audio import resample
from ..windowing import compute_windows
from .base import ModelPlugin, ModelSource, PredictionResult
from .model_files import ensure_model_files

logger = logging.getLogger(__name__)

REPO_ID = "Vladimirlv/ast-finetuned-audioset-10-10-0.4593-heart-sounds"
REVISION = "0c01accfde3dc2423b50cec89a9480e93c40c030"

# SHA-256 of every file loaded from the pinned revision (checked 2026-12-20; the two JSON
# files also match the git blob ids listed by the Hub, model.safetensors matches its LFS oid).
FILES_SHA256 = {
    "config.json": "2903661548f8a608b76cdeba199efb3851b282a7ca54c190612faa96d64f740c",
    "preprocessor_config.json": "8d04ba5a9c6fca5d39d0de2b1fd05ecf79deb589fbba279728bbebac39934231",
    "model.safetensors": "107f370a6ebbd1154ef5323c539ca1d85f7b0dce0c4d6b372bf421bb9630a489",
}

# Model label -> Myoscope label code.
LABEL_MAP = {
    "healthy": "normal",
    "unhealthy": "abnormal",
    "artifact": "poor_quality",
}

# AST features: Kaldi-style fbank, 25 ms frames with a 10 ms hop at 16 kHz, 1024 frames.
FRAME_LENGTH = 400
FRAME_SHIFT = 160


class AstHeartSoundsV1(ModelPlugin):
    name: ClassVar[str] = "ast-heart-sounds-v1"
    version: ClassVar[str] = "1.0.0"
    labels: ClassVar[tuple[str, ...]] = ("normal", "abnormal", "poor_quality")
    license: ClassVar[str] = "BSD-3-Clause"
    commercial_use_allowed: ClassVar[bool] = True
    sample_rate: ClassVar[int] = 16_000
    description: ClassVar[str] = (
        "Audio Spectrogram Transformer fine-tuned for heart sounds. Outputs normal / abnormal "
        "/ poor_quality. Does not detect myocardial infarction. Training data undocumented."
    )
    source: ClassVar[ModelSource] = ModelSource(
        kind="huggingface",
        repo_id=REPO_ID,
        revision=REVISION,
        url=f"https://huggingface.co/{REPO_ID}/tree/{REVISION}",
    )
    batch_size: ClassVar[int] = 4

    def __post_init__(self) -> None:
        self._extractor: Any = None
        self._model: Any = None
        self._torch: Any = None
        self._column_order: list[int] = []
        self._window_samples = 0

    @property
    def window_sec(self) -> float:
        return self._window_samples_for(1024) / self.sample_rate

    @staticmethod
    def _window_samples_for(max_length: int) -> int:
        return FRAME_LENGTH + (max_length - 1) * FRAME_SHIFT

    def load(self) -> None:
        import torch
        from transformers import ASTFeatureExtractor, ASTForAudioClassification

        started = time.perf_counter()
        model_dir = ensure_model_files(
            repo_id=REPO_ID,
            revision=REVISION,
            files=FILES_SHA256,
            target_dir=self.context.model_dir / self.name / REVISION,
            allow_download=self.context.allow_download,
        )
        try:
            from transformers.utils import logging as hf_logging

            hf_logging.disable_progress_bar()
        except (ImportError, AttributeError):
            pass
        with warnings.catch_warnings():
            # 128 mel bins on a 512-point FFT leave some low-frequency filters empty; this is
            # inherent to AST's Kaldi-style features and matches how the model was trained.
            warnings.filterwarnings("ignore", message="At least one mel filter has all zero")
            extractor = ASTFeatureExtractor.from_pretrained(model_dir, local_files_only=True)
        model = ASTForAudioClassification.from_pretrained(
            model_dir, local_files_only=True, use_safetensors=True
        )
        model.eval()

        if extractor.sampling_rate != self.sample_rate:
            raise RuntimeError(f"Unexpected feature extractor rate {extractor.sampling_rate}")
        id2label = {int(k): v for k, v in model.config.id2label.items()}
        if set(id2label.values()) != set(LABEL_MAP):
            raise RuntimeError(f"Unexpected model labels: {sorted(id2label.values())}")
        # Column j of our output = model class index for self.labels[j].
        label2id = {v: k for k, v in id2label.items()}
        inverse = {v: k for k, v in LABEL_MAP.items()}
        self._column_order = [label2id[inverse[code]] for code in self.labels]

        self._window_samples = self._window_samples_for(int(extractor.max_length))
        self._extractor = extractor
        self._model = model
        self._torch = torch
        self._loaded = True
        logger.info(
            "model_loaded",
            extra={
                "model": self.name,
                "revision": REVISION,
                "load_ms": round((time.perf_counter() - started) * 1000),
                "window_sec": round(self.window_sec, 3),
            },
        )

    def predict(self, waveform: np.ndarray, sr: int) -> PredictionResult:
        if not self._loaded:
            raise RuntimeError("Model is not loaded")
        torch = self._torch
        x = resample(waveform, sr, self.sample_rate)
        spans = compute_windows(x.shape[0], self._window_samples)
        segments = [x[start:end] for start, end in spans]

        probs: list[np.ndarray] = []
        with torch.inference_mode():
            for i in range(0, len(segments), self.batch_size):
                batch = segments[i : i + self.batch_size]
                features = self._extractor(
                    batch, sampling_rate=self.sample_rate, return_tensors="pt"
                )
                logits = self._model(input_values=features["input_values"]).logits
                p = torch.softmax(logits.float(), dim=-1).cpu().numpy()
                probs.append(p[:, self._column_order])
        window_probs = np.concatenate(probs, axis=0)
        spans_sec = [(s / self.sample_rate, e / self.sample_rate) for s, e in spans]
        return self.build_result(window_probs, spans_sec)
