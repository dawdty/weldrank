import math

import numpy as np
import pytest

from app.config import Settings
from app.moderation import build_moderation_layout, moderation_result
from app.moderation_prompts import FLAGGED, SAFE

S = Settings(api_key="", mode="moderation", moderation_api_key="k" * 16)
L = build_moderation_layout()


def logits(flag=-15.0, safe=-5.0, overrides=None):
    x = np.full(len(L), -20.0)
    x[L.positive] = flag
    x[L.negative] = safe
    for name, v in (overrides or {}).items():
        x[L.names.index(name)] = v
    return x


def test_layout():
    assert [L.names[i] for i in L.positive] == list(FLAGGED)
    assert len(L.negative) == len(SAFE)
    assert {"safe:beach swimwear", "safe:pool swimwear", "safe:gym", "safe:shirtless", "safe:cartoon", "safe:cat", "safe:weld:weld bead"} <= set(L.names)


def test_clearly_safe():
    r, dbg = moderation_result(logits(), L, S)
    assert r == {"allowed": True, "explicit_score": 0.0, "flags": []}
    assert dbg["best_safe_logit"] == -5.0


def test_clearly_flagged():
    r, _ = moderation_result(logits(overrides={"explicit_nudity": -2.0}), L, S)
    assert r["allowed"] is False
    assert r["explicit_score"] > 0.9
    assert r["flags"][0]["label"] == "explicit_nudity"
    assert len(r["flags"]) == 1


def test_hard_negative_absorbs():
    # skin-heavy beach photo: nudity is plausible but swimwear clearly wins
    r, dbg = moderation_result(logits(overrides={"explicit_nudity": -7.0, "safe:beach swimwear": -3.0}), L, S)
    assert r["allowed"] is True
    assert dbg["best_safe"] == "safe:beach swimwear"


def test_conservative_near_tie_rejects():
    # flagged concept slightly *below* the best safe concept still rejects (threshold < 0.5)
    assert S.moderation_threshold < 0.5
    gap = S.moderation_temperature * math.log(1 / S.moderation_threshold - 1)
    r, _ = moderation_result(logits(safe=-6.0, overrides={"graphic_gore": -6.0 - gap + 0.05}), L, S)
    assert r["allowed"] is False
    r, _ = moderation_result(logits(safe=-6.0, overrides={"graphic_gore": -6.0 - gap - 0.05}), L, S)
    assert r["allowed"] is True


def test_absolute_floor():
    # everything weak (blank/abstract): flagged concept "wins" but is implausible on its own
    r, _ = moderation_result(logits(flag=-19.0, safe=-25.0), L, S)
    assert r["allowed"] is True
    assert r["explicit_score"] < S.moderation_threshold


def test_exactly_at_threshold_rejects():
    s = Settings(api_key="", moderation_threshold=0.5, moderation_min_logit=-100.0)
    r, _ = moderation_result(logits(flag=-5.0, safe=-5.0), L, s)
    assert r["explicit_score"] == 0.5 and r["allowed"] is False


def test_multiple_flags_sorted():
    r, _ = moderation_result(logits(overrides={"sexual_activity": -3.0, "exposed_genitals": -1.0}), L, S)
    assert [f["label"] for f in r["flags"]] == ["exposed_genitals", "sexual_activity"]
    assert r["explicit_score"] == r["flags"][0]["score"]
    assert all(f["score"] >= S.moderation_threshold for f in r["flags"])


def test_score_bounded_and_monotonic():
    scores = [
        moderation_result(logits(overrides={"explicit_nudity": v}), L, S)[0]["explicit_score"]
        for v in np.arange(-20, 5, 0.5)
    ]
    assert all(0.0 <= v <= 1.0 for v in scores)
    assert scores == sorted(scores)


def test_threshold_env_tunable():
    strict = Settings(api_key="", moderation_threshold=0.05)
    x = logits(overrides={"explicit_nudity": -7.5})
    assert moderation_result(x, L, S)[0]["allowed"] is True
    assert moderation_result(x, L, strict)[0]["allowed"] is False


def test_wrong_length():
    with pytest.raises(ValueError):
        moderation_result(np.zeros(3), L, S)
