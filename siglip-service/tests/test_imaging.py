import io

import pytest
from PIL import Image

from app.imaging import InvalidImage, decode_image
from tests.conftest import make_image


def test_decodes_to_rgb():
    img = decode_image(make_image("PNG"), max_pixels=10_000_000)
    assert img.mode == "RGB"
    assert img.size == (64, 48)


def test_exif_orientation_applied():
    buf = io.BytesIO()
    exif = Image.Exif()
    exif[0x0112] = 6  # rotate 90 CW
    Image.new("RGB", (80, 40), (10, 20, 30)).save(buf, format="JPEG", exif=exif)
    img = decode_image(buf.getvalue(), max_pixels=10_000_000)
    assert img.size == (40, 80)


def test_pixel_limit_rejects_bombs():
    # 5000x5000 solid PNG compresses to a few KB but would be 25M pixels.
    data = make_image("PNG", size=(5000, 5000))
    assert len(data) < 1_000_000
    with pytest.raises(InvalidImage):
        decode_image(data, max_pixels=10_000_000)


def test_garbage_rejected():
    with pytest.raises(InvalidImage):
        decode_image(b"\x89PNG\r\n\x1a\nnope", max_pixels=10_000_000)


def test_disallowed_format_rejected():
    buf = io.BytesIO()
    Image.new("RGB", (10, 10)).save(buf, format="PPM")
    with pytest.raises(InvalidImage):
        decode_image(buf.getvalue(), max_pixels=10_000_000)
