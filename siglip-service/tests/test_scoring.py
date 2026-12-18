import numpy as np

from app.config import Settings
from app.scoring import build_layout, build_result

S = Settings(api_key="x" * 16)
L = build_layout()


def logits(pos=-12.0, neg=-12.0, overrides=None, base=-15.0):
    x = np.full(len(L), base)
    x[L.positive] = pos
    x[L.negative] = neg
    for name, v in (overrides or {}).items():
        x[L.names.index(name)] = v
    return x


def test_layout_has_all_groups_and_labels():
    assert set(L.groups) == {"joint", "process", "material", "quality"}
    assert [lbl for lbl, _ in L.groups["joint"]] == ["fillet", "butt", "lap", "corner", "edge", "tee", "plug"]
    assert [lbl for lbl, _ in L.groups["process"]] == ["tig", "mig", "stick", "flux-core", "spot"]
    assert [lbl for lbl, _ in L.groups["material"]] == ["steel", "stainless", "aluminum"]


def test_clear_weld():
    r, dbg = build_result(logits(pos=-2.0, neg=-9.0), L, S)
    assert r["is_weld"] is True
    assert r["weld_confidence"] > 0.9
    assert dbg["margin"] == 7.0


def test_negative_wins():
    r, _ = build_result(logits(pos=-8.0, overrides={"neg:food": -1.0}), L, S)
    assert r["is_weld"] is False
    assert r["weld_confidence"] < 0.1
    assert r["tags"] == []


def test_absolute_floor():
    # positive beats every negative but is itself implausible -> not a weld
    r, _ = build_result(logits(pos=-11.0, neg=-14.0), L, S)
    assert r["is_weld"] is False


def test_confidence_bounded_and_monotonic():
    confs = [build_result(logits(pos=p, neg=-5.0), L, S)[0]["weld_confidence"] for p in range(-15, 10)]
    assert all(0.0 <= c <= 1.0 for c in confs)
    assert confs == sorted(confs)


def test_tags_order_and_threshold():
    over = {"joint:fillet": 3.0, "process:tig": 3.0, "material:aluminum": 3.0, "quality:porosity": 5.0}
    r, _ = build_result(logits(pos=0.0, neg=-9.0, overrides=over), L, S)
    assert [t["label"] for t in r["tags"]] == ["fillet", "tig", "aluminum"]  # quality disabled by default
    assert all(0.55 <= t["score"] <= 1.0 for t in r["tags"])


def test_ambiguous_group_omitted():
    # joint labels all equal -> softmax 1/7 < threshold -> no joint tag
    over = {"process:mig": 4.0}
    r, _ = build_result(logits(pos=0.0, neg=-9.0, overrides=over), L, S)
    assert [t["label"] for t in r["tags"]] == ["mig"]


def test_quality_enabled():
    s = Settings(api_key="x" * 16, quality_tags=True)
    over = {"quality:porosity": 5.0}
    r, _ = build_result(logits(pos=0.0, neg=-9.0, overrides=over), L, s)
    assert r["tags"][-1]["label"] == "porosity"


def test_default_threshold_is_strict():
    assert S.weld_threshold == 0.9


def test_threshold_env_tunable():
    # small positive margin (confidence ~0.66): rejected at the strict default,
    # accepted once the threshold is lowered
    x = logits(pos=-2.0, neg=-3.0)
    r, _ = build_result(x, L, S)
    assert 0.5 < r["weld_confidence"] < 0.9 and r["is_weld"] is False
    lenient = Settings(api_key="x" * 16, weld_threshold=0.4)
    r, _ = build_result(x, L, lenient)
    assert r["is_weld"] is True
