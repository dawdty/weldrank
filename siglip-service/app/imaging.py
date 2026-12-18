"""Safe image decoding: format allow-list, decompression-bomb guard, EXIF orientation."""

from __future__ import annotations

import io
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = ("JPEG", "PNG", "WEBP", "GIF", "BMP", "TIFF")

# Never let Pillow decode anything absurd, even outside our own size check.
Image.MAX_IMAGE_PIXELS = 50_000_000


class InvalidImage(ValueError):
    """Raised when the payload is not a decodable, sane image."""


def decode_image(data: bytes, max_pixels: int, target: int = 448) -> Image.Image:
    """Decode bytes to an EXIF-oriented RGB image, or raise InvalidImage."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            img = Image.open(io.BytesIO(data), formats=ALLOWED_FORMATS)
            w, h = img.size  # header only, nothing decoded yet
            if w <= 0 or h <= 0 or w * h > max_pixels:
                raise InvalidImage(f"image dimensions {w}x{h} not allowed")
            if img.format == "JPEG":
                # DCT-domain downscale: much faster decode, model only needs 224px.
                img.draft("RGB", (target, target))
            if getattr(img, "n_frames", 1) > 1:
                img.seek(0)
            img.load()
            img = ImageOps.exif_transpose(img)
            if img.mode != "RGB":
                if img.mode in ("RGBA", "LA", "PA") or (img.mode == "P" and "transparency" in img.info):
                    img = img.convert("RGBA")
                    bg = Image.new("RGB", img.size, (255, 255, 255))
                    bg.paste(img, mask=img.getchannel("A"))
                    img = bg
                else:
                    img = img.convert("RGB")
            return img
    except InvalidImage:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise InvalidImage(str(exc)) from exc
    except (OSError, SyntaxError, ValueError, EOFError) as exc:  # truncated / corrupt files
        raise InvalidImage(f"could not decode image: {exc}") from exc
