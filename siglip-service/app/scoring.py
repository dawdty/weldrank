"""Pure decision logic on SigLIP logits (numpy only, no torch) so it is unit-testable.

SigLIP is trained with a *sigmoid* loss: every (image, text) logit is an
independent "does this caption match" score, ``logit = scale * cos + bias``.
Probabilities across prompts do not sum to 1 and absolute values are small
(a correct caption often has sigmoid(logit) of only 1-30 %). So instead of a
softmax over "weld vs not weld" we use two conditions:

1. relative: the best positive concept must beat the best negative concept,
   ``margin = max(pos) - max(neg)``;
2. absolute: the best positive concept must itself be plausible,
   ``max(pos) >= min_pos_logit``.

Both are folded into one smooth score in [0, 1] (a soft AND)::

    weld_confidence = min(sigmoid(margin / T), sigmoid((max(pos) - min_pos_logit) / T))

and ``is_weld = weld_confidence >= weld_threshold``. At threshold 0.5 this is
exactly "margin > 0 and max(pos) > min_pos_logit"; raising the threshold demands
a wider margin. The default 0.9 requires margin >= T*ln(9) (~3.3 logits at
T=1.5) and max(pos) >= min_pos_logit + ~3.3. T (temperature, in logit units) only shapes
how quickly the confidence saturates.

Tags: within each group the label logits *are* mutually exclusive, so there we
use a softmax (CLIP-style) and emit the top label only if its probability
reaches the group threshold.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from .config import Settings
from .prompts import TAG_GROUPS, WELD_NEGATIVE, WELD_POSITIVE

TAG_ORDER = ("joint", "process", "material", "quality")


@dataclass
class Layout:
    """Maps concept rows of the text-embedding matrix to their meaning."""

    concepts: list[list[str]] = field(default_factory=list)  # phrasings per row
    names: list[str] = field(default_factory=list)  # debug name per row
    positive: list[int] = field(default_factory=list)
    negative: list[int] = field(default_factory=list)
    groups: dict[str, list[tuple[str, int]]] = field(default_factory=dict)

    def _add(self, name: str, phrases: list[str]) -> int:
        self.concepts.append(phrases)
        self.names.append(name)
        return len(self.concepts) - 1

    def __len__(self) -> int:
        return len(self.concepts)


def build_layout() -> Layout:
    layout = Layout()
    for name, phrases in WELD_POSITIVE.items():
        layout.positive.append(layout._add(f"pos:{name}", phrases))
    for name, phrases in WELD_NEGATIVE.items():
        layout.negative.append(layout._add(f"neg:{name}", phrases))
    for group in TAG_ORDER:
        layout.groups[group] = [
            (label, layout._add(f"{group}:{label}", phrases))
            for label, phrases in TAG_GROUPS[group].items()
        ]
    return layout


def _sigmoid(x: float) -> float:
    if x >= 0:
        return 1.0 / (1.0 + math.exp(-x))
    e = math.exp(x)
    return e / (1.0 + e)


def weld_decision(logits: np.ndarray, layout: Layout, s: Settings) -> tuple[bool, float, dict]:
    pos = logits[layout.positive]
    neg = logits[layout.negative]
    best_pos = float(pos.max())
    best_neg = float(neg.max())
    margin = best_pos - best_neg
    t = max(s.temperature, 1e-6)
    confidence = min(_sigmoid(margin / t), _sigmoid((best_pos - s.min_pos_logit) / t))
    debug = {
        "best_pos": layout.names[layout.positive[int(pos.argmax())]],
        "best_pos_logit": best_pos,
        "best_neg": layout.names[layout.negative[int(neg.argmax())]],
        "best_neg_logit": best_neg,
        "margin": margin,
    }
    return confidence >= s.weld_threshold, confidence, debug


def _softmax(x: np.ndarray) -> np.ndarray:
    z = x - x.max()
    e = np.exp(z)
    return e / e.sum()


def group_tags(logits: np.ndarray, layout: Layout, s: Settings) -> list[dict]:
    tags: list[dict] = []
    for group in TAG_ORDER:
        if group == "quality" and not s.quality_tags:
            continue
        entries = layout.groups.get(group) or []
        if not entries:
            continue
        probs = _softmax(np.array([logits[i] for _, i in entries], dtype=np.float64))
        top = int(probs.argmax())
        if probs[top] >= s.tag_thresholds.get(group, 1.0):
            tags.append({"label": entries[top][0], "score": round(float(probs[top]), 4)})
    return tags


def build_result(logits: np.ndarray, layout: Layout, s: Settings) -> tuple[dict, dict]:
    """Returns (SiglipResult without `model`, debug info)."""
    logits = np.asarray(logits, dtype=np.float64).reshape(-1)
    if logits.shape[0] != len(layout):
        raise ValueError(f"expected {len(layout)} logits, got {logits.shape[0]}")
    is_weld, confidence, debug = weld_decision(logits, layout, s)
    tags = group_tags(logits, layout, s) if is_weld else []
    return (
        {"is_weld": bool(is_weld), "weld_confidence": round(float(confidence), 4), "tags": tags},
        debug,
    )
