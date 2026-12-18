"""FastAPI app: POST /classify, GET /healthz. See CONTRACT.md."""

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

from .classifier import Classifier
from .config import Settings, load_settings
from .imaging import InvalidImage, decode_image

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
log = logging.getLogger("siglip")

# Room for multipart boundaries/headers on top of the 1 MB file itself.
MULTIPART_OVERHEAD = 64 * 1024


def _default_classifier(settings: Settings) -> Classifier:
    from .classifier import SiglipClassifier

    return SiglipClassifier(settings)


def create_app(
    settings: Settings | None = None,
    classifier_factory: Callable[[Settings], Classifier] = _default_classifier,
) -> FastAPI:
    settings = settings or load_settings()
    expected_auth = f"Bearer {settings.api_key}".encode()
    max_body = settings.max_bytes + MULTIPART_OVERHEAD

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # Load synchronously before serving: /healthz only succeeds once ready.
        app.state.classifier = await anyio.to_thread.run_sync(classifier_factory, settings)
        app.state.sem = asyncio.Semaphore(settings.max_concurrency)
        yield

    app = FastAPI(title="welderrank-siglip", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    def too_large() -> HTTPException:
        return HTTPException(413, f"file exceeds {settings.max_bytes} bytes")

    @app.get("/healthz")
    async def healthz(request: Request):
        return {"ok": True, "model": request.app.state.classifier.model_name}

    @app.post("/classify")
    async def classify(request: Request):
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
        if len(data) > settings.max_bytes:
            raise too_large()
        if not data:
            raise HTTPException(415, "empty file")

        # 3. Decode + classify off the event loop; limit concurrent forward passes.
        t0 = time.perf_counter()
        try:
            image = await anyio.to_thread.run_sync(decode_image, data, settings.max_pixels)
        except InvalidImage as exc:
            log.info("rejected image: %s", exc)
            raise HTTPException(415, "not a supported image")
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
