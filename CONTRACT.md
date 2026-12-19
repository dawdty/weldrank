# Weldrank — build contract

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
- `welds(id uuid pk, user_id uuid → profiles, title text 1–80, image_path text, width int, height int, bytes int, score double precision default 0 (Elo, may be negative; rebased by 20261221000000_zero_scores.sql), wins int default 0, losses int default 0, tags text[] default '{}', weld_confidence real, created_at)`. Public read. **No insert/update policy for users** — inserted only by the upload route with the service role (so SigLIP can't be bypassed). Owner may delete own.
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
- Upload: `POST /api/welds` multipart `{ file, title? }` (blank title → generated from SigLIP tags, e.g. "TIG butt weld on stainless") → `201 { weld: WeldWithMeta }` | `400/401/403/413/422 { error }` (`403` = fewer than 10 votes, `422` = SigLIP says not a weld).
- Location: `POST /api/profile/location` (no body) — server reads IP/geo headers for the signed-in user and stores it. Auth agent calls it after sign-up and sign-in.
- Vote: `POST /api/vote` JSON `{ winnerId, loserId }` → `200 CastVoteResult` | `400 { error }` | `429 { error: "rate_limited" }`. Server reads the IP with `getClientIp()` from `src/lib/ip.ts`, hashes with `hashIp()`, attaches the signed-in user if any, and calls `cast_vote` with the admin client. 400 if no IP can be determined.
- **Voting is open to everyone (no sign-in), accountable via IP hash.** Commenting and uploading require sign-in (redirect to `/login?next=...`). **The 10-vote upload gate counts anonymous votes too**: progress = `get_vote_progress(ipHash, userId)`. Signed-out users see the full gate (dialog → bar → "Rank your weld"); uploading itself still requires an account, so the button sends signed-out users to `/login?next=/upload` (or signup), where their votes are claimed.
- Server helper `getVoteProgress()` in `src/lib/vote-progress.ts` (integrator-owned) — reads IP + user from the request and calls the RPC. Use it instead of reading `profiles.vote_count` for gating.
- IP hashing everywhere (votes, location) uses `src/lib/ip.ts` (`IP_HASH_SALT` env). Never store raw IPs.

---

# Round 2: Discuss forum, profile pictures, explicit-image moderation

Same rules as above: only edit files you own, no `pnpm add`/`shadcn add`, no `next build`/`next dev`, no commits, no deploys, no calls to live services (the integrator applies migrations and deploys). **Do not edit `src/lib/database.types.ts`** — the integrator regenerates it with `supabase gen types` after applying migrations; until then cast query results with `.returns<T>()` / `as T`. Shared types for this round are already in `src/lib/types.ts` (`ForumCategory`, `ForumThread`, `ForumPost`, `ModerationResult`, `AVATAR_SIZE`, `AVATAR_BUCKET`, `MAX_AVATAR_UPLOAD_BYTES`, plus `avatar_path` / `author_avatar_path` fields); `avatarUrl(path)` is in `src/lib/welds.ts`. The header already links to `/discuss`.

## Avatars — migration `supabase/migrations/20261219000000_avatars.sql` (avatar agent)
- `profiles.avatar_path text null` (not client-writable, same as location columns; written by the server route with the service role).
- Public bucket `avatars`, `file_size_limit` 200000, mime `image/webp`; path `{user_id}/{uuid}.webp`; public read, no user write policies.
- Recreate views with `create or replace view`, **appending** columns at the end (never reorder — `get_matchup` returns `setof weld_feed`): `public_profiles.avatar_path`, `weld_feed.author_avatar_path`, `comment_feed.author_avatar_path`. Column lists must match `Profile`, `WeldWithMeta`, `CommentWithMeta` in types.ts.

## Forum — migration `supabase/migrations/20261219010000_forum.sql` (forum-db agent; runs after avatars, may reference `profiles.avatar_path`)
- `forum_categories(slug text pk, name text, description text, sort_order int)` seeded, ordered by estimated frequency of use:
  1 `welding` Welding — technique, settings, troubleshooting · 2 `gear` Gear & Equipment — machines, consumables, PPE · 3 `jobs` Jobs & Careers — openings, pay, unions, career advice · 4 `projects` Projects & Fabrication — builds, design, metal art · 5 `certification` Certification & Training — tests, codes, schools · 6 `safety` Safety — fumes, PPE, shop safety · 7 `off-topic` Off-topic · 8 `support` Site Support — bugs, feedback, account help.
- `forum_threads(id uuid pk, category_slug → forum_categories, user_id → profiles, title text 3–120, body text 1–10000, created_at, last_post_at timestamptz default now(), reply_count int default 0)`.
- `forum_posts(id uuid pk, thread_id → forum_threads on delete cascade, user_id → profiles, body text 1–10000, created_at)` — replies.
- **Text only**: plain text columns, no HTML/markdown/media. Reject bodies containing NUL; trim; collapse >3 consecutive blank lines (trigger or check).
- Triggers: on reply insert/delete keep `reply_count` and `last_post_at` correct (security definer). Rate limits (raise `'rate_limited'` P0001): new thread ≤ 1 per 30 s per user, reply ≤ 1 per 10 s per user.
- RLS: public read (anon + authenticated); authenticated insert own (`user_id` defaults to `auth.uid()` and must equal it; `reply_count`/`last_post_at`/`created_at` not client-settable); owner can delete own thread/post; no client updates in v1.
- Views (security_invoker, public read): `forum_category_feed` = `ForumCategory`; `forum_thread_feed` = `ForumThread` (`recent_post_count` = opening post if created in last 48 h + replies in last 48 h; `last_poster_username` = author of newest reply, else thread author); `forum_post_feed` = `ForumPost`.
- RPC `forum_hot_threads(p_hours int default 48, p_limit int default 5) returns setof forum_thread_feed` (anon + authenticated): threads with ≥ 3 posts (opening + replies) in the window, ordered by a hot score = posts in window + 2 × distinct posters in window, decayed by age of the most recent post (e.g. divide by (hours_since_last_post + 2)^1.5). Empty when nothing qualifies.
- Indexes for: threads by (category_slug, last_post_at desc), threads by last_post_at desc, posts by (thread_id, created_at), posts by created_at (hot window).

## Forum UI (forum-ui agent) — `src/app/discuss/**`, `src/components/forum/**`
- `/discuss`: **Hot** section at the top (from `forum_hot_threads`, hidden when empty), then categories in `sort_order` with thread count + last activity, then "Latest" threads across all categories.
- `/discuss/[category]`: threads **most recent activity first** (`last_post_at desc`), paginated (`?page=`), "New thread" button.
- `/discuss/t/[id]`: opening post, then replies oldest → newest (conversation order), reply box at the bottom; text rendered as plain text with `whitespace-pre-wrap`, URLs auto-linked with `rel="nofollow ugc noopener"` (no other formatting). Owner delete.
- `/discuss/new?category=`: title + body form. Posting requires sign-in (`/login?next=...`). Insert directly with the browser Supabase client (RLS enforces ownership); map `rate_limited` to a friendly toast.
- Show authors with `<UserAvatar username avatarPath size />` (src/components/profile/user-avatar.tsx, stub now) + `<UsernameLink />`.

## Moderation service (moderation agent) — `siglip-service/**` (+ CI workflow)
- Same codebase, second container: env `SERVICE_MODE=weld|moderation` (default `weld`, current behaviour unchanged). In `moderation` mode the app exposes `POST /moderate` (Bearer `MODERATION_API_KEY`, multipart `file`, ≤ 2 MB) → `ModerationResult`, and `GET /healthz`; `/classify` is not mounted. Its own prompt sets: explicit nudity / sexual content / gore as flagged concepts vs broad safe concepts (faces, people clothed, avatars, cartoons, logos, welds, pets, landscapes, swimwear at a beach as a hard-negative to *allow*). Conservative thresholds (avatars: prefer false rejects over letting explicit through), env-tunable.
- `deploy/docker-compose.yml`: add service `moderation` (same image, `SERVICE_MODE=moderation`), start after `siglip` is healthy (startup memory peaks), `mem_limit`s sized so both fit a 4 GB droplet with 2 GB swap (document the numbers; say if it can't fit). Caddy: route `/moderate` and `/moderation/healthz` to the moderation container, everything else unchanged.
- Next.js env: `MODERATION_SERVICE_URL` (same host), `MODERATION_API_KEY`.

## Avatar upload (avatar agent) — owns `src/app/api/profile/avatar/route.ts`, `src/lib/moderation.ts`, `src/components/profile/**` (incl. replacing the `UserAvatar` stub), the avatars migration, and small edits to show avatars in: `src/components/auth/user-menu*.tsx`, `src/components/weld/username-link.tsx`, `src/components/weld/weld-card.tsx` (author line), `src/components/comments/comment-section.tsx`, `src/app/u/[username]/**`.
- `POST /api/profile/avatar` multipart `file`: auth (401), ≤ `MAX_AVATAR_UPLOAD_BYTES` (413), real image via sharp (400), rate limit 1 per 10 s (429), sharp `rotate()` → cover-resize to exactly 250×250 → webp q≈85, strip metadata; `classifyAvatar(buffer)` in `src/lib/moderation.ts` (Bearer key, 15 s timeout, zod) — service down → 503 (never accept unscreened); `!allowed` → 422 friendly message; upload to `avatars/{user_id}/{uuid}.webp` (admin client), set `profiles.avatar_path`, delete previous object. `DELETE /api/profile/avatar` removes it. Returns `{ avatar_path }`.
- Own-profile UI on `/u/[username]`: "Change photo" → file picker → square crop dialog (drag + zoom, no new deps, canvas) → upload a 250×250 webp → preview; remove photo option.

## User score — migration `supabase/migrations/20261221000000_zero_scores.sql`
- `user_score(p_user uuid) returns bigint` = sum of the user's rounded weld scores (0 if none). Appended columns: `public_profiles.user_score`, `weld_feed.author_score` + `top_comment_author_score`, `comment_feed.author_score`, `forum_thread_feed.author_score` + `last_poster_score`, `forum_post_feed.author_score`.
- UI: `formatScore` in `src/lib/welds.ts` (signed, U+2212); `<UsernameLink score=…>` renders the `UserScore` badge after every handle.
- `user_leaderboard` view (security_invoker; anon/authenticated select): users with ≥1 weld, not banned → `id, username, avatar_path, user_score, weld_count, best_score, rank` (rank 1 = highest, ties share). Rendered as the left column of /rankings.
