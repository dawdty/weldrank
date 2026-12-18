# Welderrank — build contract

Shared agreement for parallel work. If you need to change anything here, don't: note it in your final report and the integrator will reconcile.

## Stack facts (read these first)
- Next.js **16** App Router, React 19, TypeScript, Tailwind v4, pnpm. Session refresh lives in `src/proxy.ts` (Next 16 renamed `middleware.ts` → `proxy.ts`). `cookies()`, `headers()`, `params`, `searchParams` are **async**.
- shadcn here is built on **Base UI**, not Radix: no `asChild`. To render a Link as a button use `className={buttonVariants(...)}` on `<Link>`, or the Base UI `render` prop (`<Button render={<Link href="/x" />}>`). Read the file in `src/components/ui/` before using a component.
- Theme: tweakcn Solar Dusk (already in `globals.css`), `dark` class on `<html>`. Fonts Oxanium / Fira Code. Use theme tokens (`bg-card`, `text-muted-foreground`, `text-primary`...), never hard-coded colours.
- Animation: `motion` package (`import { motion, AnimatePresence } from "motion/react"`).
- Already installed: @supabase/supabase-js, @supabase/ssr, motion, browser-image-compression, zod, sharp, server-only, lucide-react, sonner. **Do not run `pnpm add` / `shadcn add`** or edit package.json — list missing deps in your report.
- Do not run `next build` or `next dev` (others are working in the same tree). Verify with `pnpm exec tsc --noEmit` and `pnpm exec eslint <your files>`.
- Do not commit, push, deploy, or call any external service.

## Shared modules (integrator-owned, import them, don't edit)
- `src/lib/types.ts` — `Profile`, `WeldWithMeta`, `CommentWithMeta`, `CastVoteResult`, `SiglipResult`, constants `VOTES_REQUIRED_TO_UPLOAD = 10`, `MAX_UPLOAD_BYTES = 1_000_000`, `WELD_BUCKET = "welds"`.
- `src/lib/supabase/client.ts` `createClient()` (browser), `src/lib/supabase/server.ts` `createClient()` + `getUser()`, `src/lib/supabase/admin.ts` `createAdminClient()` (service role, server only).
- `src/lib/welds.ts` — `weldImageUrl(path)`, `accountAgeDays(createdAt)`.
- `src/lib/ip.ts` — `getClientIp(headers)`, `hashIp(ip)` (server only).
- `src/app/layout.tsx`, `src/components/site-header.tsx` (nav: `/`, `/rankings`, `/upload`, then `<UserMenu />`).

## Database (Supabase Postgres) — schema in `supabase/migrations/`
Tables (all `public`, RLS on):
- `profiles(id uuid pk → auth.users on delete cascade, username citext unique 3–24 chars [a-z0-9_], created_at timestamptz, vote_count int default 0, location_city text, location_region text, location_country text, location_lat double precision, location_lon double precision, location_ip_hash text, location_updated_at timestamptz)`. Row created by trigger on `auth.users` insert from `raw_user_meta_data->>'username'`. Public read of all columns except `location_ip_hash`, `location_lat`, `location_lon` (expose via `public_profiles` view). Users cannot update `vote_count` or location columns directly.
- `welds(id uuid pk, user_id uuid → profiles, title text 1–80, image_path text, width int, height int, bytes int, score double precision default 1000, wins int default 0, losses int default 0, tags text[] default '{}', weld_confidence real, created_at)`. Public read. **No insert/update policy for users** — inserted only by the upload route with the service role (so SigLIP can't be bypassed). Owner may delete own.
- `votes(id bigint identity pk, voter_id uuid NULL (null = anonymous), ip_hash text NOT NULL, winner_id uuid, loser_id uuid, created_at)`. Index on (ip_hash, created_at). No direct access; written by `cast_vote`.
- `vote_throttle(key text pk, last_at timestamptz)` — keys `ip:<hash>` and `user:<uuid>`. No direct access.
- `comments(id uuid pk, weld_id uuid → welds cascade, user_id uuid → profiles, body text 1–1000, score int default 0, created_at)`. Public read; authenticated insert own; owner delete own.
- `comment_votes(comment_id, user_id, value smallint in (-1,1), pk(comment_id,user_id))`. Users read own; writes via `vote_comment`.

Views (public read, `security_invoker` off where needed so anon can read):
- `weld_feed` → columns exactly match `WeldWithMeta` (top comment = highest score, ties newest).
- `comment_feed` → columns exactly match `CommentWithMeta`.
- `public_profiles` → columns exactly match `Profile`.

RPCs (`security definer`, `set search_path = ''`, grant execute to `authenticated` unless noted):
- `cast_vote(p_winner uuid, p_loser uuid, p_ip_hash text, p_voter uuid default null) returns table(winner_score double precision, loser_score double precision, vote_count int)` — **grant to `service_role` only**; called exclusively by `POST /api/vote`, which derives the IP server-side. winner ≠ loser; Elo K=32; wins/losses++; inserts `votes` with ip_hash (+ voter_id if signed in); increments `profiles.vote_count` when p_voter is given; the returned `vote_count` is always `get_vote_progress(p_ip_hash, p_voter)` (upload-gate progress, anonymous included). **Rate limit: 1 vote per 0.4 s per IP hash AND per user** — atomic via `insert into vote_throttle ... on conflict (key) do update set last_at = now() where vote_throttle.last_at <= now() - interval '400 milliseconds' returning` for each key; if either returns no row, `raise exception 'rate_limited' using errcode = 'P0001'`.
- `get_matchup(p_exclude uuid[] default '{}') returns setof weld_feed` — 2 distinct welds; first random, second random among the 10 closest in score; excludes ids in `p_exclude` when possible. Grant to `anon` and `authenticated`.
- `get_vote_progress(p_ip_hash text, p_voter uuid default null) returns int` — service_role only. `count(*) from votes where voter_id = p_voter or (voter_id is null and ip_hash = p_ip_hash)`. **This is the upload-gate number everywhere** (arena bar, /upload lock, `POST /api/welds` 403 check).
- `claim_anonymous_votes(p_user uuid, p_ip_hash text) returns int` — service_role only. Sets `voter_id = p_user` on votes with `voter_id is null and ip_hash = p_ip_hash and created_at > now() - interval '7 days'`, adds the claimed count to `profiles.vote_count`, returns it. Called on sign-in / sign-up / auth callback so anonymous progress follows the account to other networks.
- `vote_comment(p_comment uuid, p_value smallint) returns int` — value -1/0/1 (0 clears); upserts `comment_votes`, recomputes and returns `comments.score`.
- `set_profile_location(p_user uuid, p_city text, p_region text, p_country text, p_lat double precision, p_lon double precision, p_ip_hash text) returns void` — grant to `service_role` only.

Storage: public bucket `welds`; object path `{user_id}/{weld_id}.webp`; writes by service role only.

## SigLIP service (DigitalOcean) — `siglip-service/`
- `POST /classify` — header `Authorization: Bearer $SIGLIP_API_KEY`, multipart field `file` (image ≤ 1 MB). Returns `SiglipResult`: `{ is_weld, weld_confidence, tags: [{label, score}], model }`. 401 bad key, 413 too large, 415 not an image.
- `GET /healthz` → `{ ok: true, model }`.
- Tags are lowercase short labels, e.g. joint: `fillet`, `butt`, `lap`, `corner`, `edge`, `tee`, `plug`; process: `tig`, `mig`, `stick`, `flux-core`, `spot`; material: `steel`, `stainless`, `aluminum`. Only tags above threshold, joint type first.

## Routes & ownership
| Area | Owner | Files |
|---|---|---|
| DB | db agent | `supabase/**`, `src/lib/database.types.ts`, `docs/database.md` |
| SigLIP | siglip agent | `siglip-service/**`, `.github/workflows/siglip-service.yml` |
| Auth + profile | auth agent | `src/app/(auth)/**` (`/login`, `/signup`), `src/app/auth/**` (callback, signout), `src/app/api/profile/location/route.ts`, `src/lib/geo.ts`, `src/components/auth/**`, `src/app/u/[username]/**`, `src/components/profile/**` |
| Arena + vote gate | arena agent | `src/app/page.tsx`, `src/app/api/vote/route.ts`, `src/components/arena/**`, `src/hooks/use-vote-progress.ts` |
| Card + comments + rankings | card agent | `src/components/weld/**`, `src/components/comments/**`, `src/app/rankings/**`, `src/app/weld/[id]/**` |
| Upload pipeline | upload agent | `src/app/upload/**`, `src/app/api/welds/route.ts`, `src/lib/image-compression.ts`, `src/lib/siglip.ts`, `src/components/upload/**` |

Shared component contracts (stubs exist, card agent implements, others import):
- `WeldCard` in `src/components/weld/weld-card.tsx` — see `WeldCardProps` there.
- `UsernameLink({ username, className })` in `src/components/weld/username-link.tsx`.
- `CommentSection({ weldId })` in `src/components/comments/comment-section.tsx`.
- `UserMenu()` async server component in `src/components/auth/user-menu.tsx` (auth agent).

Other cross-agent contracts:
- Upload: `POST /api/welds` multipart `{ file, title }` → `201 { weld: WeldWithMeta }` | `400/401/403/413/422 { error }` (`403` = fewer than 10 votes, `422` = SigLIP says not a weld).
- Location: `POST /api/profile/location` (no body) — server reads IP/geo headers for the signed-in user and stores it. Auth agent calls it after sign-up and sign-in.
- Vote: `POST /api/vote` JSON `{ winnerId, loserId }` → `200 CastVoteResult` | `400 { error }` | `429 { error: "rate_limited" }`. Server reads the IP with `getClientIp()` from `src/lib/ip.ts`, hashes with `hashIp()`, attaches the signed-in user if any, and calls `cast_vote` with the admin client. 400 if no IP can be determined.
- **Voting is open to everyone (no sign-in), accountable via IP hash.** Commenting and uploading require sign-in (redirect to `/login?next=...`). **The 10-vote upload gate counts anonymous votes too**: progress = `get_vote_progress(ipHash, userId)`. Signed-out users see the full gate (dialog → bar → "Rank your weld"); uploading itself still requires an account, so the button sends signed-out users to `/login?next=/upload` (or signup), where their votes are claimed.
- Server helper `getVoteProgress()` in `src/lib/vote-progress.ts` (integrator-owned) — reads IP + user from the request and calls the RPC. Use it instead of reading `profiles.vote_count` for gating.
- IP hashing everywhere (votes, location) uses `src/lib/ip.ts` (`IP_HASH_SALT` env). Never store raw IPs.
