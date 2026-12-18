import pytest

from app.config import load_settings


def test_requires_api_key(monkeypatch):
    monkeypatch.delenv("SIGLIP_API_KEY", raising=False)
    with pytest.raises(RuntimeError):
        load_settings()


def test_env_overrides(monkeypatch):
    monkeypatch.setenv("SIGLIP_API_KEY", "k" * 32)
    monkeypatch.setenv("SIGLIP_WELD_THRESHOLD", "0.7")
    monkeypatch.setenv("SIGLIP_QUALITY_TAGS", "true")
    monkeypatch.setenv("SIGLIP_TAG_THRESHOLD_JOINT", "0.4")
    s = load_settings()
    assert s.weld_threshold == 0.7 and s.quality_tags and s.tag_thresholds["joint"] == 0.4
    assert s.model_name == "google/siglip2-base-patch16-224"


def test_default_mode_is_weld(monkeypatch):
    monkeypatch.delenv("SERVICE_MODE", raising=False)
    monkeypatch.setenv("SIGLIP_API_KEY", "k" * 32)
    s = load_settings()
    assert s.mode == "weld" and s.active_max_bytes == 1_000_000


def test_default_weld_threshold(monkeypatch):
    monkeypatch.setenv("SIGLIP_API_KEY", "k" * 32)
    monkeypatch.delenv("SIGLIP_WELD_THRESHOLD", raising=False)
    assert load_settings().weld_threshold == 0.9


def test_moderation_mode_needs_moderation_key(monkeypatch):
    monkeypatch.setenv("SERVICE_MODE", "moderation")
    monkeypatch.setenv("SIGLIP_API_KEY", "k" * 32)
    monkeypatch.delenv("MODERATION_API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="MODERATION_API_KEY"):
        load_settings()


def test_moderation_mode_without_siglip_key(monkeypatch):
    monkeypatch.setenv("SERVICE_MODE", "moderation")
    monkeypatch.delenv("SIGLIP_API_KEY", raising=False)
    monkeypatch.setenv("MODERATION_API_KEY", "m" * 16)
    monkeypatch.setenv("MODERATION_THRESHOLD", "0.2")
    s = load_settings()
    assert s.active_key == "m" * 16 and s.active_max_bytes == 2_000_000
    assert s.moderation_threshold == 0.2


def test_bad_mode(monkeypatch):
    monkeypatch.setenv("SERVICE_MODE", "nope")
    monkeypatch.setenv("SIGLIP_API_KEY", "k" * 32)
    with pytest.raises(RuntimeError, match="SERVICE_MODE"):
        load_settings()
