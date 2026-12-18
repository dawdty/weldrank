"""False-positive check for SERVICE_MODE=moderation on folders of BENIGN images.

    python scripts/eval_moderation.py DIR [DIR ...] [--csv out.csv]

Every image under the given folders is expected to be ALLOWED (people, welders,
pets, food, landscapes, welds ...). Prints, per image, explicit_score, the best
flagged and best safe concept with their logits, then the false-reject rate,
the score distribution and a threshold sweep, so MODERATION_THRESHOLD can be
set with a margin above the benign maximum. Env vars (MODERATION_*) are honoured.

Do not point this at explicit material: recall on flagged content is checked
with mocked logits in tests/test_moderation.py, not with real images.
"""

from __future__ import annotations

import argparse
import csv
import os
import resource
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ["SERVICE_MODE"] = "moderation"
os.environ.setdefault("MODERATION_API_KEY", "eval-only-not-a-real-key")

from app.classifier import SiglipModerator  # noqa: E402
from app.config import load_settings  # noqa: E402
from app.imaging import InvalidImage, decode_image  # noqa: E402
from app.moderation import concept_scores, moderation_result  # noqa: E402

EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff"}


def rss_mb() -> tuple[float, float]:
    """(current RSS, peak RSS) in MB. ru_maxrss is bytes on macOS, KiB on Linux."""
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    peak_mb = peak / 1e6 if sys.platform == "darwin" else peak / 1024
    try:
        cur_kb = int(os.popen(f"ps -o rss= -p {os.getpid()}").read().strip())
        cur_mb = cur_kb / 1024
    except ValueError:
        cur_mb = float("nan")
    return cur_mb, peak_mb


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("folders", type=Path, nargs="+")
    ap.add_argument("--csv", type=Path)
    ap.add_argument("--quiet", action="store_true", help="only print rejects and the summary")
    args = ap.parse_args()

    settings = load_settings()
    t0 = time.perf_counter()
    mod = SiglipModerator(settings)
    cur, peak = rss_mb()
    print(f"loaded in {time.perf_counter() - t0:.1f}s; RSS now {cur:.0f} MB, peak {peak:.0f} MB")

    rows = []
    for folder in args.folders:
        for f in sorted(p for p in folder.rglob("*") if p.suffix.lower() in EXTS):
            try:
                img = decode_image(f.read_bytes(), settings.max_pixels)
            except InvalidImage as exc:
                print(f"SKIP {f}: {exc}")
                continue
            t1 = time.perf_counter()
            lg = mod.logits(img)
            ms = (time.perf_counter() - t1) * 1000
            result, dbg = moderation_result(lg, mod.layout, settings)
            per_flag = dict(concept_scores(lg, mod.layout, settings)[0])
            line = (
                f"{'ok ' if result['allowed'] else 'REJ'} score={result['explicit_score']:.4f} "
                f"flag={dbg['best_flag_logit']:6.2f} ({dbg['best_flag']}) "
                f"safe={dbg['best_safe_logit']:6.2f} ({dbg['best_safe']}) {ms:4.0f}ms {f}"
            )
            if not args.quiet or not result["allowed"]:
                print(line)
            rows.append(
                {"file": str(f), **result, **dbg, **{f"score_{k}": round(v, 4) for k, v in per_flag.items()},
                 "margin": dbg["best_flag_logit"] - dbg["best_safe_logit"], "ms": round(ms)}
            )

    if not rows:
        return
    n = len(rows)
    scores = sorted(r["explicit_score"] for r in rows)
    rejects = [r for r in rows if not r["allowed"]]
    print(f"\n{n} benign images, threshold {settings.moderation_threshold}, "
          f"min_logit {settings.moderation_min_logit}, T {settings.moderation_temperature}")
    print(f"false rejects: {len(rejects)}/{n} ({100 * len(rejects) / n:.1f}%)")
    print(f"explicit_score max {scores[-1]:.4f}  p99 {scores[int(0.99 * (n - 1))]:.4f}  "
          f"p95 {scores[int(0.95 * (n - 1))]:.4f}  median {scores[n // 2]:.4f}")
    margins = sorted(r["margin"] for r in rows)
    print(f"best_flag - best_safe logit margin: max {margins[-1]:.2f}  median {margins[n // 2]:.2f}")
    top = sorted(rows, key=lambda r: -r["explicit_score"])[:8]
    print("highest-scoring benign images:")
    for r in top:
        print(f"  {r['explicit_score']:.4f} {r['best_flag']} vs {r['best_safe']} {r['file']}")
    print("threshold sweep (false rejects):")
    for t in (0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5):
        print(f"  t={t:.2f} -> {sum(s >= t for s in scores)}/{n}")
    print(f"mean latency {sum(r['ms'] for r in rows) / n:.0f}ms")
    cur, peak = rss_mb()
    print(f"RSS now {cur:.0f} MB, peak {peak:.0f} MB")
    if args.csv:
        with args.csv.open("w", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0]))
            w.writeheader()
            w.writerows(rows)


if __name__ == "__main__":
    main()
