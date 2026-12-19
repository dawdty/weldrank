# syntax=docker/dockerfile:1.7
# WeldRank SigLIP 2 service (CPU): weld classifier, or avatar moderation with
# SERVICE_MODE=moderation. Model weights are baked into the image.
FROM python:3.11-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HF_HOME=/opt/hf \
    HF_HUB_DISABLE_TELEMETRY=1

WORKDIR /app

# CPU-only torch wheel (~200 MB instead of ~2.5 GB of CUDA libs).
ARG TORCH_VERSION=2.16.0
RUN pip install --index-url https://download.pytorch.org/whl/cpu "torch==${TORCH_VERSION}"

COPY requirements.txt requirements-api.txt ./
RUN pip install -r requirements.txt

# Bake the weights in at build time so cold starts never hit the Hub.
ARG SIGLIP_MODEL=google/siglip2-base-patch16-224
ENV SIGLIP_MODEL=${SIGLIP_MODEL}
COPY scripts/download_model.py scripts/download_model.py
RUN python scripts/download_model.py "${SIGLIP_MODEL}" && chmod -R a+rX /opt/hf

COPY app ./app

RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin siglip
USER siglip

ENV HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    PORT=8080
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
    CMD python -c "import urllib.request,os;urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8080\")}/healthz',timeout=4)" || exit 1

# One worker: the model is loaded once per process; concurrency is handled by
# SIGLIP_MAX_CONCURRENCY + torch threads instead of extra processes.
CMD ["sh", "-c", "exec uvicorn app.main:get_app --factory --host 0.0.0.0 --port ${PORT} --workers 1 --timeout-keep-alive 5 --no-server-header --proxy-headers --forwarded-allow-ips='*'"]
