"""Run the real classifier over a folder of images to tune thresholds.

    python scripts/eval.py path/to/images [--csv out.csv]

Put welds and non-welds in sub-folders named e.g. `weld/` and `not_weld/`
(any folder name containing "not" / "neg" counts as a negative) to also get
accuracy at a sweep of thresholds. Raw logits are printed so you can choose
SIGLIP_MIN_POS_LOGIT / SIGLIP_WELD_THRESHOLD; env vars are honoured.
"""

from __future__ import annotations

import argparse
import csv
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("SIGLIP_API_KEY", "eval-only-not-a-real-key")

from app.classifier import SiglipClassifier  # noqa: E402
from app.config import load_settings  # noqa: E402
from app.imaging import InvalidImage, decode_image  # noqa: E402
from app.scoring import build_result  # noqa: E402

EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff"}


def expected_label(path: Path, root: Path) -> bool | None:
    parts = [p.lower() for p in path.relative_to(root).parts[:-1]]
    if not parts:
        return None
    return not any(("not" in p or "neg" in p) for p in parts)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", type=Path)
    ap.add_argument("--csv", type=Path)
    args = ap.parse_args()

    settings = load_settings()
    clf = SiglipClassifier(settings)
    files = sorted(p for p in args.folder.rglob("*") if p.suffix.lower() in EXTS)
    rows = []
    for f in files:
        try:
            img = decode_image(f.read_bytes(), settings.max_pixels)
        except InvalidImage as exc:
            print(f"SKIP {f}: {exc}")
            continue
        t0 = time.perf_counter()
        logits = clf.logits(img)
        ms = (time.perf_counter() - t0) * 1000
        result, dbg = build_result(logits, clf.layout, settings)
        exp = expected_label(f, args.folder)
        mark = "" if exp is None else (" OK " if exp == result["is_weld"] else " XX ")
        tags = ",".join(f"{t['label']}:{t['score']:.2f}" for t in result["tags"])
        print(
            f"{mark}{'WELD' if result['is_weld'] else 'no  '} conf={result['weld_confidence']:.3f} "
            f"pos={dbg['best_pos_logit']:6.2f} ({dbg['best_pos']}) neg={dbg['best_neg_logit']:6.2f} "
            f"({dbg['best_neg']}) {ms:4.0f}ms [{tags}] {f.relative_to(args.folder)}"
        )
        rows.append({"file": str(f), "expected": exp, **result, **dbg, "tags": tags, "ms": round(ms)})

    labelled = [r for r in rows if r["expected"] is not None]
    if labelled:
        print("\nthreshold sweep (weld_confidence >= t):")
        for t in (0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95):
            tp = sum(r["expected"] and r["weld_confidence"] >= t for r in labelled)
            fn = sum(r["expected"] and r["weld_confidence"] < t for r in labelled)
            fp = sum((not r["expected"]) and r["weld_confidence"] >= t for r in labelled)
            tn = sum((not r["expected"]) and r["weld_confidence"] < t for r in labelled)
            acc = (tp + tn) / len(labelled)
            print(f"  t={t:.2f} acc={acc:.3f} tp={tp} fn={fn} fp={fp} tn={tn}")
    if rows:
        print(f"\nmean latency {sum(r['ms'] for r in rows) / len(rows):.0f}ms over {len(rows)} images")
    if args.csv and rows:
        with args.csv.open("w", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0]))
            w.writeheader()
            w.writerows(rows)


if __name__ == "__main__":
    main()
