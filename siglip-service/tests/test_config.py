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
