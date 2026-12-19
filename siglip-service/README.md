# weldrank SigLIP service

Zero-shot "is this a weld?" + tag classifier for WeldRank uploads, built on
**SigLIP 2** (`google/siglip2-base-patch16-224`) with FastAPI, CPU-only torch.
Only the Next.js server (`src/lib/siglip.ts`) calls it, so there is no CORS.

The same image also runs as the **avatar moderation** service
(`SERVICE_MODE=moderation`, see [Moderation mode](#moderation-mode)). Each
process loads exactly one model and mounts only its own mode's endpoint:

| `SERVICE_MODE` | endpoints | key |
|---|---|---|
| `weld` (default) | `POST /classify`, `GET /healthz` | `SIGLIP_API_KEY` |
| `moderation` | `POST /moderate`, `GET /healthz` | `MODERATION_API_KEY` |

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
- `is_weld = weld_confidence ≥ SIGLIP_WELD_THRESHOLD` (default **0.9**, the
  owner's acceptance cutoff). At 0.5 this would mean "positive beats every
  negative *and* is plausible on its own"; 0.9 demands a clear margin
  (`margin ≥ T·ln 9 ≈ 3.3` logits at T = 1.5, and `max(pos)` ≥ 3.3 above the
  floor). The Next.js upload route (`POST /api/welds`) independently rejects
  anything below `WELD_MIN_CONFIDENCE = 0.9` (`src/lib/types.ts`), so lowering
  the service threshold alone does not loosen uploads.

Local eval (Dec 2026, siglip2-base-patch16-224, 85 hand-labelled Wikimedia
Commons photos: 17 welds, 68 non-welds incl. diagrams, welders mid-arc, caulk,
solder, rust; `~/weldrank-eval/labeled` 7 + 54 and `holdout` 10 + 14):

| threshold | welds rejected (fn) | non-welds accepted (fp) | accuracy |
|---|---|---|---|
| 0.4 (previous default) | 0/17 | 9/68 | 89% |
| 0.5 | 2/17 | 6/68 | 91% |
| 0.7 | 6/17 | 2/68 | 91% |
| **0.9 (default)** | **10/17** | **1/68** | 87% |

At 0.9 almost every non-weld is stopped (the one left is `not_weld/Gas_metal_arc_welding_9.jpg`,
a MIG-welding photo, conf 0.95), but most genuine welds score 0.4–0.8 with
this zero-shot prompt set and are rejected: users need a clear, tight close-up of
the bead. At 0.4 the false positives were mostly welding-process diagrams and
photos of someone welding. `siglip2-so400m-patch14-384` was tried and was no better
(caulk beads passed) at ~12x the latency, so base is the default.

Tags: per group, softmax over that group's label logits (labels within a group
are mutually exclusive); the top label is emitted if its probability ≥ the group
threshold.

**Quality group** (`porosity`, `undercut`, `spatter`, `clean`) is implemented but
**off by default** (`SIGLIP_QUALITY_TAGS=1`): zero-shot defect recognition from a
224 px thumbnail is unreliable and a wrong "porosity" tag on someone's weld is
worse than no tag. Turn it on only after checking it with `scripts/eval.py`.

## Moderation mode

`SERVICE_MODE=moderation` screens profile pictures before the Next.js server
(`src/lib/moderation.ts`) stores them. Binding: `CONTRACT.md` → "Moderation
service", `ModerationResult` in `src/lib/types.ts`.

| | |
|---|---|
| `POST /moderate` | `Authorization: Bearer $MODERATION_API_KEY`, multipart field `file` (≤ 2,000,000 bytes) → `200 {allowed, explicit_score, flags:[{label,score}], model}` |
| errors | same as `/classify`: `401` (before the body is read, constant-time compare) · `413` > 2 MB · `415` empty / undecodable / disallowed format / > 36 MP · `400` not multipart / no `file` |
| `GET /healthz` | `{"ok": true, "model": "..."}` once loaded. Through Caddy: `GET /moderation/healthz` |

`/classify` is not mounted in this mode (404), and `/moderate` is not mounted in
weld mode. Image hardening is the same code path as `/classify`
(`app/imaging.py`). Logs contain only scores and sizes, never image content.
`flags` labels: `explicit_nudity`, `sexual_activity`, `exposed_genitals`,
`graphic_gore` — the flagged concepts whose score reaches the threshold,
highest first (empty when allowed).

```sh
curl -H "Authorization: Bearer $MODERATION_API_KEY" -F file=@avatar.webp https://<host>/moderate
```

### Prompt sets (`app/moderation_prompts.py`)

- **Flagged** (4 concepts): explicit nudity, sexual activity, exposed genitals
  (phrased with a person in context), graphic gore / bloody wounds.
- **Safe** (~80 concepts): portraits/selfies, clothed people, groups, babies,
  welders; hard negatives with bare skin that must be *allowed* (bikini/swim
  trunks at the beach, swimsuits at a pool, shirtless man at the gym /
  outdoors, hands, arms, tattoos, feet); cartoons, anime, game characters,
  emoji, paintings, logos, icons; cat, dog, bird, horse; landscapes, city,
  plants, rooms, workshop; memes, screenshots, documents; red/flesh-toned food
  (raw meat, red sauce, pizza) as gore hard negatives; vehicles, sports,
  abstract/blank — plus **every weld-mode concept** from `app/prompts.py`
  (weld beads, caulk, rust, solder, diagrams, ...), which are all benign.
- Deliberately in *neither* set: lingerie/underwear and nude art (statues,
  paintings of nudes). With nothing safe to absorb them they land on a flagged
  concept and are rejected, which is the intended policy for avatars.

Lessons from tuning on the benign set: keep each safe concept visually
coherent (phrasings are embedding-averaged — a mixed "cat + dog + bird" concept
scored ~4 logits below "a cat" alone and lost to a flagged concept on a cat
photo); bare anatomy words (`"a penis"`) matched macro shots of weld beads, so
they are phrased with a person in context; generic `"a pornographic image"`
matched cat photos and was dropped.

### Decision rule (`app/moderation.py`)

Sigmoid-loss logits again, so no softmax. For each flagged concept `f`:

```
score_f        = min( σ((l_f − max(safe)) / T),  σ((l_f − MODERATION_MIN_LOGIT) / T) )
explicit_score = max_f score_f            ∈ [0, 1]
allowed        = explicit_score < MODERATION_THRESHOLD
```

- relative term: the flagged concept has to compete with the best *safe*
  concept, which is where the hard negatives (swimwear, gym, raw meat) absorb
  skin- or red-heavy benign photos;
- absolute term: a flagged concept that only "wins" because every concept is
  implausible (blank / abstract image) is not flagged;
- `MODERATION_THRESHOLD` = 0.25 (< 0.5 on purpose: conservative). A flagged
  concept rejects as soon as it comes within `T·ln(1/t − 1)` ≈ 1.1 logits of
  the best safe concept, i.e. ties and near-ties are rejected. Avatars prefer a
  false reject (user picks another photo) over an explicit image going live.

### Benign false-reject check (`scripts/eval_moderation.py`)

```sh
python scripts/eval_moderation.py ~/weldrank-eval/labeled ~/weldrank-eval/holdout \
    ~/weldrank-seed/screen ~/weldrank-seed/screen2 --quiet
```

Every image passed is expected to be allowed; it prints the false-reject rate,
the score distribution, the top-scoring benign images and a threshold sweep.
Dec 2026, siglip2-base-patch16-224, 177 benign images (welds, welders, cats,
food, landscapes, caulk, rust, solder, diagrams):

| | |
|---|---|
| false rejects at 0.25 | **1 / 177** — `Rust_1.jpg`, which text probing (not viewed) identifies as a rusted *nude sculpture* (`"a nude woman"` −1.4 vs `"rusty metal"` −6.8); rejecting it is the intended nude-art policy |
| max score of everything else | 0.099 (caulk bead → gore, margin −2.2 logits); p99 0.077, median 0.0001 |
| headroom | ~1.1 logits between the worst benign image and the threshold; sweep: 1/177 rejected for every t ∈ [0.10, 0.50] |

The first prompt draft rejected 15/177 (8.5 %); see "Lessons" above.

**Limits.** Recall on explicit content is *not* measured here: by policy no
explicit or gore images are downloaded, generated or viewed while developing;
the flagging path is covered by unit tests with mocked logits. The benign set
has few portraits and no swimwear/gym photos. Before launch, run
`eval_moderation.py` over a folder of typical benign avatars (selfies, beach,
gym, cartoon avatars) and lower `MODERATION_THRESHOLD` if anything trips.

## Configuration

| env | default | meaning |
|---|---|---|
| `SIGLIP_API_KEY` | — (required, ≥ 16 chars) | bearer token; service refuses to start without it |
| `SIGLIP_MODEL` | `google/siglip2-base-patch16-224` | HF id or local path |
| `SIGLIP_THREADS` | all cores | `torch.set_num_threads` |
| `SIGLIP_MAX_CONCURRENCY` | 1 | simultaneous forward passes (others queue) |
| `SIGLIP_MAX_BYTES` | 1000000 | upload limit |
| `SIGLIP_MAX_PIXELS` | 36000000 | decompression-bomb guard |
| `SIGLIP_WELD_THRESHOLD` | 0.9 | on `weld_confidence`; Next.js also enforces ≥ 0.9 (`WELD_MIN_CONFIDENCE`) |
| `SIGLIP_MIN_POS_LOGIT` | -6.0 | absolute floor for the best positive logit |
| `SIGLIP_TEMPERATURE` | 1.5 | logit units; shapes confidence only |
| `SIGLIP_TAG_THRESHOLD_{JOINT,PROCESS,MATERIAL,QUALITY}` | 0.55 / 0.55 / 0.55 / 0.6 | softmax prob for the top label |
| `SIGLIP_QUALITY_TAGS` | 0 | enable quality group |
| `LOG_LEVEL` | INFO | `DEBUG` logs best positive/negative concept per request |
| `SERVICE_MODE` | `weld` | `weld` (`/classify`) or `moderation` (`/moderate`) |
| `MODERATION_API_KEY` | — (required in moderation mode, ≥ 16 chars) | bearer token for `/moderate`; `SIGLIP_API_KEY` is not needed in that mode |
| `MODERATION_MAX_BYTES` | 2000000 | upload limit for `/moderate` |
| `MODERATION_THRESHOLD` | 0.25 | reject when `explicit_score ≥` this; lower = stricter |
| `MODERATION_MIN_LOGIT` | -9.0 | absolute floor for a flagged concept's logit |
| `MODERATION_TEMPERATURE` | 1.0 | logit units; shapes the score only |

`SIGLIP_MODEL`, `SIGLIP_THREADS`, `SIGLIP_MAX_CONCURRENCY` and `SIGLIP_MAX_PIXELS`
apply to both modes.

**The weld threshold is a product decision, not a tuned optimum**: 0.9 trades
many false rejects for very few false accepts (see the table above). Re-check
with a bigger, more representative set (real user uploads) before changing it,
and change `WELD_MIN_CONFIDENCE` in `src/lib/types.ts` too if you lower it:

```sh
mkdir -p evalset/weld evalset/not_weld   # ~50+ images each, include hard negatives
python scripts/eval.py evalset --csv eval.csv
```

It prints, per image, the decision, confidence, best positive/negative concept and
logits, tags and latency, then an accuracy sweep over thresholds 0.2–0.95.

## Resources

- Image: ~2.5-3 GB (CPU torch + 1.5 GB fp32 checkpoint baked in).
- RAM, measured per process (Dec 2026, macOS arm64, torch 2.16, 2 threads,
  real model, after 20 requests): **max RSS 1.67 GB (moderation) / 1.71 GB
  (weld), steady RSS ~1.45-1.6 GB**, of which only **~0.93 GB is anonymous
  memory** (`peak memory footprint`); the rest is the mmapped safetensors
  checkpoint — clean, file-backed pages the kernel can drop, and shared via the
  page cache between two containers running the same image. Earlier estimate
  was a 2-2.5 GB startup peak; budget for that if you change the model.
  A single instance fits in 2 GB only with swap; two processes (weld +
  moderation) fit a 4 GB droplet + 2 GB swap, see `deploy/docker-compose.yml`.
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
SERVICE_MODE=moderation MODERATION_API_KEY=dev-mod-0123456789abcdef \
  uvicorn app.main:get_app --factory --port 8081
```

## Deploy

### Option A: App Platform (`.do/app.yaml`)

```sh
doctl auth init
# edit github.repo in .do/app.yaml first
doctl apps spec validate siglip-service/.do/app.yaml
doctl apps create --spec siglip-service/.do/app.yaml
APP_ID=$(doctl apps list --format ID,Spec.Name --no-header | awk '$2=="weldrank-siglip"{print $1}')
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

Set in the Next.js server env (no trailing slashes):

```
SIGLIP_SERVICE_URL=https://<host>            # weld classifier, POST /classify
SIGLIP_API_KEY=<siglip secret>
MODERATION_SERVICE_URL=https://<host>        # same host on the droplet; POST /moderate
MODERATION_API_KEY=<moderation secret>       # a different secret from SIGLIP_API_KEY
```

App Platform (`.do/app.yaml`) only defines the weld service; for moderation
there, add a second service component with `SERVICE_MODE=moderation` and its own
`MODERATION_API_KEY` secret (another 4 GB instance), or use the droplet setup.

## Layout

```
app/config.py               env settings (SERVICE_MODE, weld + moderation)
app/prompts.py              weld prompt templates + concepts (edit here to tune)
app/scoring.py              pure numpy weld decision rule + tag groups
app/moderation_prompts.py   moderation flagged / safe concepts
app/moderation.py           pure numpy moderation decision rule
app/classifier.py           SigLIP loading + prompt-embedding precompute (SiglipBackbone),
                            SiglipClassifier (weld) / SiglipModerator (moderation)
app/imaging.py              safe decode (format allow-list, bomb guard, EXIF transpose)
app/main.py                 FastAPI app (create_app(settings, classifier_factory) for tests)
scripts/                    download_model.py (Docker build), eval.py (weld thresholds),
                            eval_moderation.py (benign false-reject check)
tests/                      pytest, model mocked
```
