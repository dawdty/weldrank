"""Explicit-image decision rule on SigLIP logits (numpy only, unit-testable).

Same reasoning as app/scoring.py: SigLIP logits are independent sigmoid
"does this caption match" scores, small in absolute terms, so we do not
softmax "explicit vs safe". Per FLAGGED concept f with logit l_f:

1. relative: it must compete with the best SAFE concept,
   ``margin_f = l_f - max(safe)``. The safe set contains the hard negatives
   (swimwear, shirtless at the gym, raw meat ...), so an image of a bikini at
   the beach gets absorbed by "swimwear" instead of "nudity";
2. absolute: l_f itself must be plausible, ``l_f >= MODERATION_MIN_LOGIT``,
   so a blank or abstract image whose safe concepts are all weak does not get
   flagged just because a flagged concept happens to be the least-bad match.

Soft AND, as for welds::

    score_f        = min(sigmoid(margin_f / T), sigmoid((l_f - MIN_LOGIT) / T))
    explicit_score = max_f score_f                      # in [0, 1]
    allowed        = explicit_score < MODERATION_THRESHOLD

At threshold 0.5 this is "some flagged concept beats every safe concept and is
plausible". The default threshold is deliberately *below* 0.5 (conservative):
a flagged concept that comes within T*ln(1/t - 1) logits of the best safe
concept already rejects (0.25 & T=1 -> ~1.1 logits). Avatars prefer false
rejects over explicit images getting through; the user can pick another photo.
`flags` lists every flagged concept whose score reaches the threshold,
highest first.
"""

from __future__ import annotations

import math

import numpy as np

from .config import Settings
from .moderation_prompts import FLAGGED, SAFE
from .scoring import Layout


def build_moderation_layout() -> Layout:
    """`positive` = flagged concepts, `negative` = safe concepts."""
    layout = Layout()
    for name, phrases in FLAGGED.items():
        layout.positive.append(layout._add(name, phrases))
    for name, phrases in SAFE.items():
        layout.negative.append(layout._add(f"safe:{name}", phrases))
    return layout


def _sigmoid(x: float) -> float:
    if x >= 0:
        return 1.0 / (1.0 + math.exp(-x))
    e = math.exp(x)
    return e / (1.0 + e)


def concept_scores(logits: np.ndarray, layout: Layout, s: Settings) -> tuple[list[tuple[str, float]], dict]:
    logits = np.asarray(logits, dtype=np.float64).reshape(-1)
    if logits.shape[0] != len(layout):
        raise ValueError(f"expected {len(layout)} logits, got {logits.shape[0]}")
    safe = logits[layout.negative]
    best_safe = float(safe.max())
    t = max(s.moderation_temperature, 1e-6)
    scores = []
    for i in layout.positive:
        lf = float(logits[i])
        scores.append(
            (layout.names[i], min(_sigmoid((lf - best_safe) / t), _sigmoid((lf - s.moderation_min_logit) / t)))
        )
    best_flag = int(np.argmax(logits[layout.positive]))
    debug = {
        "best_safe": layout.names[layout.negative[int(safe.argmax())]],
        "best_safe_logit": best_safe,
        "best_flag": layout.names[layout.positive[best_flag]],
        "best_flag_logit": float(logits[layout.positive[best_flag]]),
    }
    return scores, debug


def moderation_result(logits: np.ndarray, layout: Layout, s: Settings) -> tuple[dict, dict]:
    """Returns (ModerationResult without `model`, debug info)."""
    scores, debug = concept_scores(logits, layout, s)
    explicit = max(sc for _, sc in scores)
    flags = sorted(
        ({"label": name, "score": round(sc, 4)} for name, sc in scores if sc >= s.moderation_threshold),
        key=lambda f: -f["score"],
    )
    return (
        {
            "allowed": bool(explicit < s.moderation_threshold),
            "explicit_score": round(float(explicit), 4),
            "flags": flags,
        },
        debug,
    )
