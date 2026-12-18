"""FastAPI app. SERVICE_MODE=weld: POST /classify; SERVICE_MODE=moderation:
POST /moderate. GET /healthz in both. See CONTRACT.md."""

from __future__ import annotations

import asyncio
import hmac
import logging
import os
import time
from contextlib import asynccontextmanager
from typing import Callable

import anyio
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.datastructures import UploadFile

from .classifier import Classifier, Moderator
from .config import Settings, load_settings
from .imaging import InvalidImage, decode_image

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
log = logging.getLogger("siglip")

# Room for multipart boundaries/headers on top of the file itself.
MULTIPART_OVERHEAD = 64 * 1024


def _default_classifier(settings: Settings):
    """One model per process: the weld classifier or the moderator, by mode."""
    if settings.mode == "moderation":
        from .classifier import SiglipModerator

        return SiglipModerator(settings)
    from .classifier import SiglipClassifier

    return SiglipClassifier(settings)


def create_app(
    settings: Settings | None = None,
    classifier_factory: Callable[[Settings], Classifier | Moderator] = _default_classifier,
) -> FastAPI:
    settings = settings or load_settings()
    settings.validate()
    moderation = settings.mode == "moderation"
    expected_auth = f"Bearer {settings.active_key}".encode()
    max_bytes = settings.active_max_bytes
    max_body = max_bytes + MULTIPART_OVERHEAD

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # Load synchronously before serving: /healthz only succeeds once ready.
        app.state.classifier = await anyio.to_thread.run_sync(classifier_factory, settings)
        app.state.sem = asyncio.Semaphore(settings.max_concurrency)
        yield

    title = "weldrank-moderation" if moderation else "weldrank-siglip"
    app = FastAPI(title=title, lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    def too_large() -> HTTPException:
        return HTTPException(413, f"file exceeds {max_bytes} bytes")

    @app.get("/healthz")
    async def healthz(request: Request):
        return {"ok": True, "model": request.app.state.classifier.model_name}

    async def read_upload(request: Request) -> bytes | JSONResponse:
        """Auth, size limits and multipart parsing shared by /classify and /moderate."""
        # 1. Auth before touching the body. Constant-time compare on bytes.
        given = request.headers.get("authorization", "").encode()
        if not hmac.compare_digest(given, expected_auth):
            return JSONResponse(
                {"detail": "invalid or missing API key"},
                status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )

        # 2. Size: reject on Content-Length, then cap the actual stream (chunked uploads).
        try:
            declared = int(request.headers.get("content-length", "0"))
        except ValueError:
            raise HTTPException(400, "bad content-length")
        if declared > max_body:
            raise too_large()
        body = bytearray()
        async for chunk in request.stream():
            body += chunk
            if len(body) > max_body:
                raise too_large()

        async def replay():
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        buffered = Request(request.scope, receive=replay)
        try:
            form = await buffered.form(max_files=1, max_fields=4, max_part_size=max_body)
        except Exception:
            raise HTTPException(400, "expected multipart/form-data with a `file` field")
        upload = form.get("file")
        if not isinstance(upload, UploadFile):
            raise HTTPException(400, "missing `file` field")
        data = await upload.read()
        await form.close()
        if len(data) > max_bytes:
            raise too_large()
        if not data:
            raise HTTPException(415, "empty file")
        return data

    async def decode(data: bytes):
        try:
            return await anyio.to_thread.run_sync(decode_image, data, settings.max_pixels)
        except InvalidImage as exc:
            log.info("rejected image: %s", exc)
            raise HTTPException(415, "not a supported image")

    if moderation:

        @app.post("/moderate")
        async def moderate(request: Request):
            data = await read_upload(request)
            if isinstance(data, JSONResponse):
                return data
            t0 = time.perf_counter()
            image = await decode(data)
            moderator: Moderator = request.app.state.classifier
            async with request.app.state.sem:
                result = await anyio.to_thread.run_sync(moderator.moderate, image)
            ms = (time.perf_counter() - t0) * 1000
            # Log scores only, never image content.
            log.info(
                "moderate allowed=%s score=%.3f flags=%s size=%dx%d bytes=%d %.0fms",
                result["allowed"],
                result["explicit_score"],
                ",".join(f["label"] for f in result["flags"]),
                image.width,
                image.height,
                len(data),
                ms,
            )
            return JSONResponse(result, headers={"Server-Timing": f"moderate;dur={ms:.0f}"})

    else:

        @app.post("/classify")
        async def classify(request: Request):
            data = await read_upload(request)
            if isinstance(data, JSONResponse):
                return data
            # 3. Decode + classify off the event loop; limit concurrent forward passes.
            t0 = time.perf_counter()
            image = await decode(data)
            classifier: Classifier = request.app.state.classifier
            async with request.app.state.sem:
                result = await anyio.to_thread.run_sync(classifier.classify, image)
            ms = (time.perf_counter() - t0) * 1000
            log.info(
                "classify is_weld=%s conf=%.3f tags=%s size=%dx%d bytes=%d %.0fms",
                result["is_weld"],
                result["weld_confidence"],
                ",".join(t["label"] for t in result["tags"]),
                image.width,
                image.height,
                len(data),
                ms,
            )
            return JSONResponse(result, headers={"Server-Timing": f"classify;dur={ms:.0f}"})

    return app


def get_app() -> FastAPI:
    """uvicorn factory entry point: `uvicorn app.main:get_app --factory`."""
    return create_app()
