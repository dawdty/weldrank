import os

from tests.conftest import API_KEY, make_image


def post(client, data, headers, name="weld.jpg", ctype="image/jpeg"):
    return client.post("/classify", files={"file": (name, data, ctype)}, headers=headers)


def test_healthz(client):
    r = client.get("/healthz")
    assert r.status_code == 200
    assert r.json() == {"ok": True, "model": "fake/siglip2"}


def test_classify_response_shape(client, auth):
    r = post(client, make_image(), auth)
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"is_weld", "weld_confidence", "tags", "model"}
    assert isinstance(body["is_weld"], bool)
    assert 0.0 <= body["weld_confidence"] <= 1.0
    assert all(set(t) == {"label", "score"} for t in body["tags"])
    assert body["tags"][0]["label"] == "fillet"
    assert body["model"] == "fake/siglip2"


def test_missing_auth(client):
    assert post(client, make_image(), {}).status_code == 401


def test_wrong_key(client):
    r = post(client, make_image(), {"Authorization": "Bearer nope"})
    assert r.status_code == 401
    assert r.headers["www-authenticate"] == "Bearer"


def test_wrong_scheme(client):
    assert post(client, make_image(), {"Authorization": API_KEY}).status_code == 401


def test_auth_checked_before_size(client):
    big = b"x" * 2_000_000
    assert post(client, big, {}).status_code == 401


def test_too_large(client, auth):
    big = os.urandom(1_000_001)
    assert post(client, big, auth).status_code == 413


def test_exactly_at_limit_is_not_413(client, auth):
    data = os.urandom(1_000_000)  # random bytes: not an image, but not too large
    assert post(client, data, auth).status_code == 415


def test_chunked_body_over_limit(client, auth):
    def gen():
        for _ in range(40):
            yield b"0" * 65536

    headers = {**auth, "Content-Type": "multipart/form-data; boundary=xyz"}
    r = client.post("/classify", content=gen(), headers=headers)
    assert r.status_code == 413


def test_not_an_image(client, auth):
    r = post(client, b"%PDF-1.4 definitely not an image", auth, "x.pdf", "application/pdf")
    assert r.status_code == 415


def test_truncated_image(client, auth):
    data = make_image(size=(400, 400))
    assert post(client, data[: len(data) // 3], auth).status_code == 415


def test_empty_file(client, auth):
    assert post(client, b"", auth).status_code == 415


def test_missing_file_field(client, auth):
    r = client.post("/classify", data={"title": "x"}, headers=auth)
    assert r.status_code == 400


def test_not_multipart(client, auth):
    r = client.post("/classify", content=make_image(), headers={**auth, "Content-Type": "image/jpeg"})
    assert r.status_code == 400


def test_png_and_webp_accepted(client, auth):
    assert post(client, make_image("PNG"), auth, "a.png", "image/png").status_code == 200
    assert post(client, make_image("WEBP"), auth, "a.webp", "image/webp").status_code == 200
