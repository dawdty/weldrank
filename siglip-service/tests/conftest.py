import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.main import create_app

API_KEY = "test-key-0123456789abcdef"


class FakeClassifier:
    model_name = "fake/siglip2"

    def __init__(self, settings):
        self.calls = []

    def classify(self, image):
        self.calls.append(image)
        return {
            "is_weld": True,
            "weld_confidence": 0.91,
            "tags": [{"label": "fillet", "score": 0.8}, {"label": "tig", "score": 0.7}],
            "model": self.model_name,
        }


@pytest.fixture
def settings():
    return Settings(api_key=API_KEY)


@pytest.fixture
def client(settings):
    app = create_app(settings, classifier_factory=FakeClassifier)
    with TestClient(app) as c:
        yield c


@pytest.fixture
def auth():
    return {"Authorization": f"Bearer {API_KEY}"}


def make_image(fmt="JPEG", size=(64, 48), color=(200, 120, 40), **save_kwargs) -> bytes:
    buf = io.BytesIO()
    mode = "RGBA" if fmt == "PNG" else "RGB"
    Image.new(mode, size, color).save(buf, format=fmt, **save_kwargs)
    return buf.getvalue()
