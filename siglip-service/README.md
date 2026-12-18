# welderrank SigLIP service

Zero-shot "is this a weld?" + tag classifier for Welderrank uploads, built on
**SigLIP 2** (`google/siglip2-base-patch16-224`) with FastAPI, CPU-only torch.
Only the Next.js server (`src/lib/siglip.ts`) calls it, so there is no CORS.

## API (binding: `CONTRACT.md`, `SiglipResult` in `src/lib/types.ts`)

| | |
|---|---|
| `POST /classify` | `Authorization: Bearer $SIGLIP_API_KEY`, multipart field `file` (≤ 1,000,000 bytes) → `200 {is_weld, weld_confidence, tags:[{label,score}], model}` |
| errors | `401` bad/missing key (checked before the body is read) · `413` file > 1 MB (or body > 1 MB + 64 KiB) · `415` empty / not decodable / disallowed format / > 36 MP · `400` not multipart or no `file` field. Body: `{"detail": "..."}` |
| `GET /healthz` | `{"ok": true, "model": "google/siglip2-base-patch16-224"}`, served only once the model is loaded |

Accepted formats: JPEG, PNG, WebP, GIF (first frame), BMP, TIFF. EXIF orientation
is applied, transparency is flattened onto white. `tags` is empty when `is_weld` is false.
Order: joint type, process, material (quality only if enabled), at most one per group.
Response header `Server-Timing: classify;dur=<ms>`.

```sh
curl -H "Authorization: Bearer $SIGLIP_API_KEY" -F file=@weld.jpg https://<host>/classify
```

## Model choice

`google/siglip2-base-patch16-224` (375 M params total, of which the vision tower
is 93 M). SigLIP 2 base improves zero-shot accuracy over SigLIP 1 / CLIP at the
same size, and the 224 px / patch16 variant is the cheapest SigLIP 2 checkpoint:
196 image tokens per forward. `so400m` variants are ~4-5× slower on CPU for a few
points of accuracy; for this binary-ish task base is enough. Override with
`SIGLIP_MODEL` (e.g. `google/siglip2-base-patch16-256` for slightly better
detail at ~1.3× cost) — it must be passed as a build arg too, since weights are
baked in: `docker build --build-arg SIGLIP_MODEL=...`.

The text tower (282 M params, mostly the 256 k-token Gemma embedding table) is
only used at startup: all prompts are encoded once in batches, ensembled into one
embedding per concept, and the text tower is then deleted. Per request only the
image is encoded, followed by a single `(C×768)·(768)` matmul.

## Decision rule (`app/scoring.py`)

SigLIP is trained with a sigmoid loss, so logits are independent per caption and
a softmax over "weld vs. not weld" would be wrong. Instead:

- Concepts: 6 positive concepts (weld bead, TIG, MIG, stick, welded joint,
  aluminum weld) and 21 broad negative concepts (people, welder in helmet, food,
  piped icing, caulk/glue beads, animals, vehicles, landscapes, interiors,
  plants, screenshots, text/memes, drawings, renders, abstract/blank, plain or
  rusty metal, machinery, welding machine/helmet/tools, solder on PCBs,
  rope/chain/zipper, jewelry). Each concept = several phrasings × 3 templates,
  embedding-averaged.
- `margin = max(pos) − max(neg)`; absolute plausibility `max(pos) ≥ SIGLIP_MIN_POS_LOGIT`.
- `weld_confidence = min(σ(margin/T), σ((max(pos) − SIGLIP_MIN_POS_LOGIT)/T))` ∈ [0,1].
- `is_weld = weld_confidence ≥ SIGLIP_WELD_THRESHOLD` (default 0.4). At 0.5 this
  would mean "positive beats every negative *and* is plausible on its own"; 0.4
  allows a slight negative margin so real welds are not rejected.

Local eval (Dec 2026, siglip2-base-patch16-224, 85 hand-labelled Wikimedia
Commons photos: 17 welds, 68 non-welds incl. diagrams, welders mid-arc, caulk,
solder, rust): at 0.4, 0/17 welds rejected, 9/68 non-welds accepted (89%).
Remaining false positives are mostly welding-process diagrams and photos of
someone welding. `siglip2-so400m-patch14-384` was tried and was no better
(caulk beads passed) at ~12x the latency, so base is the default.

Tags: per group, softmax over that group's label logits (labels within a group
are mutually exclusive); the top label is emitted if its probability ≥ the group
threshold.

**Quality group** (`porosity`, `undercut`, `spatter`, `clean`) is implemented but
**off by default** (`SIGLIP_QUALITY_TAGS=1`): zero-shot defect recognition from a
224 px thumbnail is unreliable and a wrong "porosity" tag on someone's weld is
worse than no tag. Turn it on only after checking it with `scripts/eval.py`.

## Configuration

| env | default | meaning |
|---|---|---|
| `SIGLIP_API_KEY` | — (required, ≥ 16 chars) | bearer token; service refuses to start without it |
| `SIGLIP_MODEL` | `google/siglip2-base-patch16-224` | HF id or local path |
| `SIGLIP_THREADS` | all cores | `torch.set_num_threads` |
| `SIGLIP_MAX_CONCURRENCY` | 1 | simultaneous forward passes (others queue) |
| `SIGLIP_MAX_BYTES` | 1000000 | upload limit |
| `SIGLIP_MAX_PIXELS` | 36000000 | decompression-bomb guard |
| `SIGLIP_WELD_THRESHOLD` | 0.4 | on `weld_confidence` |
| `SIGLIP_MIN_POS_LOGIT` | -6.0 | absolute floor for the best positive logit |
| `SIGLIP_TEMPERATURE` | 1.5 | logit units; shapes confidence only |
| `SIGLIP_TAG_THRESHOLD_{JOINT,PROCESS,MATERIAL,QUALITY}` | 0.55 / 0.55 / 0.55 / 0.6 | softmax prob for the top label |
| `SIGLIP_QUALITY_TAGS` | 0 | enable quality group |
| `LOG_LEVEL` | INFO | `DEBUG` logs best positive/negative concept per request |

**The weld thresholds are priors, not tuned values** (the real checkpoint could
not be downloaded in the dev environment). Tune before launch:

```sh
mkdir -p evalset/weld evalset/not_weld   # ~50+ images each, include hard negatives
python scripts/eval.py evalset --csv eval.csv
```

It prints, per image, the decision, confidence, best positive/negative concept and
logits, tags and latency, then an accuracy sweep over thresholds. Prefer false
accepts over false rejects (a rejected genuine weld is a frustrated user; a
non-weld still has to survive votes).

## Resources

- Image: ~2.5-3 GB (CPU torch + 1.5 GB fp32 checkpoint baked in).
- RAM: startup peak ~2-2.5 GB (full checkpoint + text batch), steady ~1 GB
  after the text tower is dropped. Use ≥ 4 GB instances (2 GB will likely OOM at boot).
- Latency (image encode, measured with the full-size architecture): ~45-50 ms on
  an Apple M4; expect roughly 150-400 ms on a 2-vCPU shared DO instance, plus
  decode. Startup: ~10-30 s (load + encode 354 prompts + warm-up).

## Local development

```sh
cd siglip-service
uv venv --python 3.11 .venv && source .venv/bin/activate
uv pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt -r requirements-dev.txt
pytest                                   # model is mocked; needs only requirements-dev.txt
SIGLIP_API_KEY=dev-key-0123456789abcdef uvicorn app.main:get_app --factory --port 8080
```

## Deploy

### Option A: App Platform (`.do/app.yaml`)

```sh
doctl auth init
# edit github.repo in .do/app.yaml first
doctl apps spec validate siglip-service/.do/app.yaml
doctl apps create --spec siglip-service/.do/app.yaml
APP_ID=$(doctl apps list --format ID,Spec.Name --no-header | awk '$2=="welderrank-siglip"{print $1}')
```

Set the secret (never commit the real value): in the control panel → App →
Settings → `siglip` component → Environment Variables → `SIGLIP_API_KEY` →
Encrypt, or put the value into a local copy of the spec and run
`doctl apps update $APP_ID --spec <local-copy>` (App Platform stores it
encrypted and returns `EV[...]` in `doctl apps spec get $APP_ID`, which is safe
to commit back). Generate one with `openssl rand -hex 32`.

```sh
doctl apps get $APP_ID --format DefaultIngress          # -> SIGLIP_SERVICE_URL
doctl apps logs $APP_ID siglip --type run --follow
doctl apps create-deployment $APP_ID                    # manual redeploy
```

Instance: `apps-s-2vcpu-4gb`. Health check: `/healthz`, 60 s initial delay.

### Option B: Droplet + Docker + Caddy

See [`deploy/droplet.md`](deploy/droplet.md) (`docker compose` with Caddy for automatic HTTPS).

### Next.js side

Set `SIGLIP_SERVICE_URL=https://<host>` (no trailing slash) and
`SIGLIP_API_KEY=<same secret>` in the Next.js server env.

## Layout

```
app/config.py      env settings
app/prompts.py     prompt templates + concepts (edit here to tune)
app/scoring.py     pure numpy decision rule + tag groups
app/classifier.py  SigLIP loading, prompt-embedding precompute, image inference
app/imaging.py     safe decode (format allow-list, bomb guard, EXIF transpose)
app/main.py        FastAPI app (create_app(settings, classifier_factory) for tests)
scripts/           download_model.py (Docker build), eval.py (threshold tuning)
tests/             pytest, model mocked
```
