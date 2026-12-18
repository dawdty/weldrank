"""Runtime configuration, read once from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field

DEFAULT_MODEL = "google/siglip2-base-patch16-224"


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    return default if raw in (None, "") else float(raw)


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    return default if raw in (None, "") else int(raw)


def _env_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw in (None, ""):
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class Settings:
    # Auth / model
    api_key: str
    model_name: str = DEFAULT_MODEL
    threads: int = 0  # 0 -> torch default (all cores)
    max_concurrency: int = 1  # simultaneous forward passes; 1 avoids thread oversubscription

    # Upload limits
    max_bytes: int = 1_000_000  # matches MAX_UPLOAD_BYTES in src/lib/types.ts
    max_pixels: int = 36_000_000  # decompression-bomb guard (e.g. 6000x6000)

    # Weld decision rule (see app/scoring.py)
    weld_threshold: float = 0.5
    min_pos_logit: float = -6.0
    temperature: float = 1.5

    # Tag groups: softmax probability the top label must reach
    tag_thresholds: dict[str, float] = field(
        default_factory=lambda: {"joint": 0.55, "process": 0.55, "material": 0.55, "quality": 0.6}
    )
    quality_tags: bool = False


def load_settings() -> Settings:
    api_key = os.environ.get("SIGLIP_API_KEY", "")
    if len(api_key) < 16:
        raise RuntimeError("SIGLIP_API_KEY must be set (at least 16 characters)")
    return Settings(
        api_key=api_key,
        model_name=os.environ.get("SIGLIP_MODEL", DEFAULT_MODEL),
        threads=_env_int("SIGLIP_THREADS", 0),
        max_concurrency=max(1, _env_int("SIGLIP_MAX_CONCURRENCY", 1)),
        max_bytes=_env_int("SIGLIP_MAX_BYTES", 1_000_000),
        max_pixels=_env_int("SIGLIP_MAX_PIXELS", 36_000_000),
        weld_threshold=_env_float("SIGLIP_WELD_THRESHOLD", 0.5),
        min_pos_logit=_env_float("SIGLIP_MIN_POS_LOGIT", -6.0),
        temperature=_env_float("SIGLIP_TEMPERATURE", 1.5),
        tag_thresholds={
            "joint": _env_float("SIGLIP_TAG_THRESHOLD_JOINT", 0.55),
            "process": _env_float("SIGLIP_TAG_THRESHOLD_PROCESS", 0.55),
            "material": _env_float("SIGLIP_TAG_THRESHOLD_MATERIAL", 0.55),
            "quality": _env_float("SIGLIP_TAG_THRESHOLD_QUALITY", 0.6),
        },
        quality_tags=_env_bool("SIGLIP_QUALITY_TAGS", False),
    )
