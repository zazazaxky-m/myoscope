"""ml-service HTTP API. Internal only: it is never routed through the gateway.

Run with ``uvicorn --factory app.main:create_app``.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated, Any

import anyio
from fastapi import FastAPI, File, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import __version__
from .audio import AudioError, AudioTooLargeError, decode_audio
from .config import Settings
from .logging_setup import configure_logging, request_id_var
from .plugins import ModelRegistry, PluginContext, default_registry
from .problems import (
    ProblemError,
    http_error_handler,
    problem_error_handler,
    validation_error_handler,
)
from .runtime import ModelRuntime, ModelState
from .schemas import (
    AudioInfoOut,
    HealthOut,
    ModelInfoOut,
    ModelSourceOut,
    ModelsOut,
    PredictOut,
    ProblemOut,
    ReadyOut,
    WindowOut,
)

logger = logging.getLogger("ml_service")


def _problem_doc(description: str, code: str, status: int, detail: str) -> dict[str, Any]:
    return {
        "model": ProblemOut,
        "description": description,
        "content": {
            "application/problem+json": {
                "example": {
                    "type": f"urn:myoscope:problem:{code}",
                    "title": {
                        413: "Content Too Large",
                        422: "Unprocessable Content",
                        503: "Service Unavailable",
                    }[status],
                    "status": status,
                    "detail": detail,
                    "code": code,
                }
            }
        },
    }


def create_app(
    settings: Settings | None = None,
    registry: ModelRegistry | None = None,
    *,
    load_model: bool = True,
) -> FastAPI:
    settings = settings or Settings()
    configure_logging(settings.log_level)
    registry = registry or default_registry()
    plugin = registry.create(
        settings.active_model,
        PluginContext(model_dir=settings.model_dir, allow_download=settings.model_auto_download),
        settings.deployment_purpose,
    )
    runtime = ModelRuntime(plugin)
    limits = settings.audio_limits()
    semaphore = asyncio.Semaphore(settings.ml_max_concurrency)

    if settings.torch_num_threads:
        import torch

        torch.set_num_threads(settings.torch_num_threads)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        logger.info(
            "service_starting",
            extra={"model": plugin.name, "deployment_purpose": settings.deployment_purpose},
        )
        if load_model:
            runtime.start_loading()
        yield

    app = FastAPI(
        title="Myoscope ml-service",
        version=__version__,
        description=(
            "Internal AI service. Decodes a heart-sound recording, runs the active model "
            "plugin and returns structured probabilities. **Not exposed through the gateway.**"
            "\n\nThe default model does not detect myocardial infarction (heart attack)."
        ),
        lifespan=lifespan,
    )
    app.state.runtime = runtime
    app.state.settings = settings
    app.add_exception_handler(ProblemError, problem_error_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, http_error_handler)

    @app.middleware("http")
    async def request_context(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        incoming = request.headers.get("x-request-id", "")
        rid = incoming if 0 < len(incoming) <= 128 and incoming.isprintable() else str(uuid.uuid4())
        token = request_id_var.set(rid)
        started = time.perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-ID"] = rid
            return response
        finally:
            quiet = request.url.path in ("/health", "/ready") and status < 500
            logger.log(
                logging.DEBUG if quiet else logging.INFO,
                "request",
                extra={
                    "method": request.method,
                    "path": request.url.path,
                    "status": status,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                },
            )
            request_id_var.reset(token)

    # ------------------------------------------------------------------------ health

    @app.get("/health", response_model=HealthOut, tags=["health"], summary="Liveness")
    async def health() -> HealthOut:
        return HealthOut()

    @app.get(
        "/ready",
        response_model=ReadyOut,
        tags=["health"],
        summary="Readiness: 200 once the model is loaded",
        responses={503: {"model": ReadyOut, "description": "Model still loading or failed"}},
    )
    async def ready() -> Response:
        body = ReadyOut(status=runtime.state.value, model=plugin.name)
        code = 200 if runtime.state is ModelState.READY else 503
        return JSONResponse(status_code=code, content=body.model_dump())

    # ------------------------------------------------------------------------ models

    @app.get("/v1/models", response_model=ModelsOut, tags=["models"], summary="Registered models")
    async def list_models() -> ModelsOut:
        items = []
        for name in registry.names():
            cls = registry.get(name)
            active = name == plugin.name
            items.append(
                ModelInfoOut(
                    name=cls.name,
                    version=cls.version,
                    labels=list(cls.labels),
                    license=cls.license,
                    commercial_use_allowed=cls.commercial_use_allowed,
                    sample_rate=cls.sample_rate,
                    description=cls.description,
                    source=ModelSourceOut(**vars(cls.source)) if cls.source else None,
                    active=active,
                    state=runtime.state.value if active else "inactive",
                    window_sec=round(plugin.window_sec, 4) if active else None,
                )
            )
        return ModelsOut(
            active_model=plugin.name,
            deployment_purpose=settings.deployment_purpose,
            models=items,
        )

    # ------------------------------------------------------------------------ predict

    @app.post(
        "/v1/predict",
        response_model=PredictOut,
        tags=["predict"],
        summary="Classify one heart-sound recording with the active model",
        description=(
            "Multipart upload with a single `file` field. Any common audio format and any sample "
            "rate is accepted (WAV, FLAC, OGG, MP3, M4A/AAC, ...); the file name and "
            "Content-Type are ignored. Duration must be 3-120 s and size at most 20 MB. "
            "Recordings longer than one model window are split; probabilities are averaged "
            "and per-window results are returned."
        ),
        responses={
            413: _problem_doc(
                "File too large", "file_too_large", 413, "The file is larger than the 20 MB limit."
            ),
            422: _problem_doc(
                "Audio rejected. `code` is one of audio_empty, audio_not_decodable, "
                "audio_too_short, audio_too_long, audio_unsupported, validation_error.",
                "audio_too_short",
                422,
                "The recording is 1.5 s long; at least 3 s is required.",
            ),
            503: _problem_doc(
                "Model not loaded yet (retry later)",
                "model_not_ready",
                503,
                "The model is still loading.",
            ),
        },
    )
    async def predict(
        file: Annotated[UploadFile, File(description="Heart-sound recording.")],
    ) -> PredictOut:
        if runtime.state is not ModelState.READY:
            raise ProblemError(
                503,
                "model_not_ready",
                "The model failed to load."
                if runtime.state is ModelState.FAILED
                else "The model is still loading.",
                headers={"Retry-After": "10"},
            )
        data = await file.read(limits.max_bytes + 1)
        await file.close()
        if len(data) > limits.max_bytes:
            raise ProblemError(
                413,
                AudioTooLargeError.code,
                f"The file is larger than the {limits.max_bytes // 2**20} MB limit.",
            )

        async with semaphore:
            try:
                decoded = await anyio.to_thread.run_sync(decode_audio, data, limits)
            except AudioError as exc:
                status = 413 if isinstance(exc, AudioTooLargeError) else 422
                logger.info("audio_rejected", extra={"code": exc.code})
                raise ProblemError(status, exc.code, exc.message) from None
            del data
            started = time.perf_counter()
            result = await anyio.to_thread.run_sync(
                plugin.predict, decoded.waveform, decoded.sample_rate
            )
            inference_ms = round((time.perf_counter() - started) * 1000)

        logger.info(
            "prediction",
            extra={
                "model": plugin.name,
                "label": result.label,
                "windows": len(result.windows),
                "duration_sec": round(decoded.duration_sec, 2),
                "sample_rate_hz": decoded.sample_rate,
                "decoder": decoded.decoder,
                "inference_ms": inference_ms,
            },
        )
        return PredictOut(
            label=result.label,
            probabilities=result.probabilities,
            windows=[WindowOut(**vars(w)) for w in result.windows],
            model_name=plugin.name,
            model_version=plugin.version,
            model_revision=plugin.revision,
            inference_ms=inference_ms,
            audio=AudioInfoOut(
                duration_sec=round(decoded.duration_sec, 3),
                sample_rate_hz=decoded.sample_rate,
                channels=decoded.channels,
                container=decoded.container,
                codec=decoded.codec,
            ),
        )

    return app
