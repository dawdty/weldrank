import os

import pytest

from app.config import Settings
from app.main import create_app
from tests.conftest import API_KEY, MOD_KEY, FakeClassifier, FakeModerator, make_image


def post(client, data, headers, name="avatar.jpg", ctype="image/jpeg", path="/moderate"):
    return client.post(path, files={"file": (name, data, ctype)}, headers=headers)


# --- mode switching ---------------------------------------------------------


def test_weld_mode_has_no_moderate(client, auth):
    assert post(client, make_image(), auth).status_code == 404


def test_moderation_mode_has_no_classify(mod_client, mod_auth):
    assert post(mod_client, make_image(), mod_auth, path="/classify").status_code == 404


def test_moderation_healthz(mod_client):
    r = mod_client.get("/healthz")
    assert r.status_code == 200
    assert r.json() == {"ok": True, "model": "fake/siglip2"}


def test_factory_receives_moderation_settings(mod_settings):
    seen = []

    def factory(s):
        seen.append(s.mode)
        return FakeModerator(s)

    from fastapi.testclient import TestClient

    with TestClient(create_app(mod_settings, classifier_factory=factory)):
        pass
    assert seen == ["moderation"]


def test_moderation_requires_its_own_key():
    with pytest.raises(RuntimeError, match="MODERATION_API_KEY"):
        create_app(Settings(api_key=API_KEY, mode="moderation", moderation_api_key="short"), FakeModerator)


def test_unknown_mode_rejected():
    with pytest.raises(RuntimeError, match="SERVICE_MODE"):
        create_app(Settings(api_key=API_KEY, mode="both"), FakeClassifier)


# --- auth -------------------------------------------------------------------


def test_missing_auth(mod_client):
    r = post(mod_client, make_image(), {})
    assert r.status_code == 401
    assert r.headers["www-authenticate"] == "Bearer"


def test_weld_key_not_accepted_for_moderation():
    s = Settings(api_key=API_KEY, mode="moderation", moderation_api_key=MOD_KEY)
    from fastapi.testclient import TestClient

    with TestClient(create_app(s, classifier_factory=FakeModerator)) as c:
        assert post(c, make_image(), {"Authorization": f"Bearer {API_KEY}"}).status_code == 401
        assert post(c, make_image(), {"Authorization": f"Bearer {MOD_KEY}"}).status_code == 200


def test_moderation_key_not_accepted_for_classify():
    s = Settings(api_key=API_KEY, moderation_api_key=MOD_KEY)
    from fastapi.testclient import TestClient

    with TestClient(create_app(s, classifier_factory=FakeClassifier)) as c:
        r = post(c, make_image(), {"Authorization": f"Bearer {MOD_KEY}"}, path="/classify")
        assert r.status_code == 401


def test_wrong_scheme(mod_client):
    assert post(mod_client, make_image(), {"Authorization": MOD_KEY}).status_code == 401


def test_auth_checked_before_size(mod_client):
    assert post(mod_client, b"x" * 3_000_000, {}).status_code == 401


# --- size limit (2 MB) ------------------------------------------------------


def test_too_large(mod_client, mod_auth):
    assert post(mod_client, os.urandom(2_000_001), mod_auth).status_code == 413


def test_between_1mb_and_2mb_is_not_413(mod_client, mod_auth):
    # weld mode would 413 this; moderation allows up to 2 MB (random bytes -> 415)
    assert post(mod_client, os.urandom(1_500_000), mod_auth).status_code == 415


def test_chunked_body_over_limit(mod_client, mod_auth):
    def gen():
        for _ in range(40):
            yield b"0" * 65536

    headers = {**mod_auth, "Content-Type": "multipart/form-data; boundary=xyz"}
    assert mod_client.post("/moderate", content=gen(), headers=headers).status_code == 413


# --- bad input --------------------------------------------------------------


def test_not_an_image(mod_client, mod_auth):
    r = post(mod_client, b"%PDF-1.4 nope", mod_auth, "x.pdf", "application/pdf")
    assert r.status_code == 415


def test_truncated_image(mod_client, mod_auth):
    data = make_image(size=(400, 400))
    assert post(mod_client, data[: len(data) // 3], mod_auth).status_code == 415


def test_empty_file(mod_client, mod_auth):
    assert post(mod_client, b"", mod_auth).status_code == 415


def test_missing_file_field(mod_client, mod_auth):
    assert mod_client.post("/moderate", data={"x": "y"}, headers=mod_auth).status_code == 400


def test_not_multipart(mod_client, mod_auth):
    headers = {**mod_auth, "Content-Type": "image/jpeg"}
    assert mod_client.post("/moderate", content=make_image(), headers=headers).status_code == 400


# --- response shape ---------------------------------------------------------


def test_allowed_response_shape(mod_client, mod_auth):
    r = post(mod_client, make_image(), mod_auth)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"allowed", "explicit_score", "flags", "model"}
    assert body["allowed"] is True and body["flags"] == []
    assert 0.0 <= body["explicit_score"] <= 1.0
    assert r.headers["server-timing"].startswith("moderate;dur=")


def test_flagged_response_shape(mod_client, mod_auth):
    # synthetic solid-colour image; the fake moderator flags it (no real content involved)
    r = post(mod_client, make_image(color=(255, 0, 0)), mod_auth)
    body = r.json()
    assert r.status_code == 200
    assert body["allowed"] is False
    assert all(set(f) == {"label", "score"} for f in body["flags"])
    assert body["flags"][0]["label"] == "explicit_nudity"


def test_webp_and_png_accepted(mod_client, mod_auth):
    assert post(mod_client, make_image("WEBP"), mod_auth, "a.webp", "image/webp").status_code == 200
    assert post(mod_client, make_image("PNG"), mod_auth, "a.png", "image/png").status_code == 200
