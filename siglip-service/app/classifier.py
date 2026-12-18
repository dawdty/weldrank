"""SigLIP 2 zero-shot classifier. torch/transformers are imported lazily so the
API layer and tests can run without them."""

from __future__ import annotations

import gc
import logging
import time
from typing import Protocol

import numpy as np
from PIL import Image

from .config import Settings
from .moderation import build_moderation_layout, moderation_result
from .moderation_prompts import TEMPLATES as MODERATION_TEMPLATES
from .prompts import TEMPLATES, expand
from .scoring import Layout, build_layout, build_result

log = logging.getLogger("siglip")

TEXT_BATCH = 64
MAX_TEXT_LEN = 64  # SigLIP 2 was trained with max_length=64 padding


class Classifier(Protocol):
    model_name: str

    def classify(self, image: Image.Image) -> dict: ...


class Moderator(Protocol):
    model_name: str

    def moderate(self, image: Image.Image) -> dict: ...


def _pooled(out):
    """transformers v5 returns BaseModelOutputWithPooling from get_*_features; v4 a tensor."""
    return out if hasattr(out, "dim") else out.pooler_output


class SiglipBackbone:
    """Loads SigLIP once, encodes the concept prompts of `layout`, drops the text
    tower and serves `logits(image)`. Subclasses only choose the prompt set and
    the decision rule, so each process holds exactly one model."""

    templates: tuple[str, ...] = TEMPLATES

    def _build_layout(self) -> Layout:
        raise NotImplementedError

    def _warm_up(self) -> None:
        self.logits(Image.new("RGB", (224, 224), (128, 128, 128)))

    def __init__(self, settings: Settings):
        import torch
        from transformers import AutoModel, AutoProcessor

        self.settings = settings
        self.model_name = settings.model_name
        self.layout: Layout = self._build_layout()
        self._torch = torch

        if settings.threads > 0:
            torch.set_num_threads(settings.threads)
        try:
            torch.set_num_interop_threads(1)
        except RuntimeError:  # already set (e.g. reloaded in tests)
            pass

        t0 = time.perf_counter()
        self.processor = AutoProcessor.from_pretrained(settings.model_name)
        model = AutoModel.from_pretrained(settings.model_name, dtype=torch.float32)
        model.eval()
        self.logit_scale = float(model.logit_scale.exp().item())
        self.logit_bias = float(model.logit_bias.item())

        self.text_matrix = self._encode_concepts(model)  # (C, D), L2-normalised
        # Text tower is no longer needed (~280M params incl. 256k-token embeddings).
        if hasattr(model, "text_model"):
            del model.text_model
        gc.collect()
        self.model = model
        log.info(
            "loaded %s in %.1fs: %d concepts, scale=%.2f bias=%.2f, threads=%d",
            settings.model_name,
            time.perf_counter() - t0,
            len(self.layout),
            self.logit_scale,
            self.logit_bias,
            torch.get_num_threads(),
        )
        self._warm_up()

    def _encode_concepts(self, model) -> np.ndarray:
        torch = self._torch
        prompts: list[str] = []
        owner: list[int] = []
        for ci, phrases in enumerate(self.layout.concepts):
            for p in expand(phrases, self.templates):
                prompts.append(p)
                owner.append(ci)
        feats = []
        with torch.inference_mode():
            for i in range(0, len(prompts), TEXT_BATCH):
                batch = self.processor(
                    text=prompts[i : i + TEXT_BATCH],
                    padding="max_length",
                    max_length=MAX_TEXT_LEN,
                    truncation=True,
                    return_tensors="pt",
                )
                f = _pooled(model.get_text_features(**batch))
                feats.append(torch.nn.functional.normalize(f.float(), dim=-1))
        all_feats = torch.cat(feats).numpy()
        owner_arr = np.asarray(owner)
        matrix = np.stack([all_feats[owner_arr == ci].mean(axis=0) for ci in range(len(self.layout))])
        matrix /= np.linalg.norm(matrix, axis=1, keepdims=True)
        log.info("encoded %d prompts into %d concept embeddings", len(prompts), len(matrix))
        return matrix.astype(np.float32)

    def logits(self, image: Image.Image) -> np.ndarray:
        torch = self._torch
        with torch.inference_mode():
            inputs = self.processor(images=image, return_tensors="pt")
            f = _pooled(self.model.get_image_features(pixel_values=inputs["pixel_values"]))
            f = torch.nn.functional.normalize(f.float(), dim=-1).numpy()[0]
        return self.text_matrix @ f * self.logit_scale + self.logit_bias



class SiglipClassifier(SiglipBackbone):
    """Weld mode: POST /classify."""

    def _build_layout(self) -> Layout:
        return build_layout()

    def classify(self, image: Image.Image) -> dict:
        result, debug = build_result(self.logits(image), self.layout, self.settings)
        log.debug("decision %s %s", result, debug)
        return {**result, "model": self.model_name}


class SiglipModerator(SiglipBackbone):
    """Moderation mode: POST /moderate."""

    templates = MODERATION_TEMPLATES

    def _build_layout(self) -> Layout:
        return build_moderation_layout()

    def moderate(self, image: Image.Image) -> dict:
        result, debug = moderation_result(self.logits(image), self.layout, self.settings)
        log.debug("moderation %s %s", result, debug)
        return {**result, "model": self.model_name}
