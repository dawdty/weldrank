# Database

Supabase Postgres. Schema: `supabase/migrations/20261218000000_init.sql`. Types: `src/lib/database.types.ts` (hand-written, generated format).

## Apply

```sh
supabase login
supabase link --project-ref <project-ref>
supabase db push                 # applies supabase/migrations/*
supabase gen types typescript --linked --schema public > src/lib/database.types.ts   # optional, replaces the hand-written types
```

Local (needs Docker): `supabase start`, then `supabase db reset` (applies the migration + `seed.sql`). The seed is empty on purpose; see the comments in `supabase/seed.sql` for how to bootstrap data via the app.

Dashboard settings that `db push` does not apply: Auth, then URL Configuration (Site URL and redirect URL `<site>/auth/callback`), plus the email confirmation setting.

## Environment variables

| Var | Used by |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | all clients, `weldImageUrl()` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser and server (RLS) clients |
| `SUPABASE_SERVICE_ROLE_KEY` | `createAdminClient()`: upload route, `/api/vote`, `/api/profile/location`. Server only. |

## Objects

- Tables: `profiles`, `welds`, `votes`, `vote_throttle`, `comments`, `comment_votes` (all RLS on).
- Views (read with `.from(...)`): `weld_feed` (= `WeldWithMeta`), `comment_feed` (= `CommentWithMeta`), `public_profiles` (= `Profile`).
- RPCs:

| Function | Caller | Notes |
|---|---|---|
| `cast_vote(p_winner, p_loser, p_ip_hash, p_voter?)` | service_role only (`/api/vote`) | Returns one row `{winner_score, loser_score, vote_count}`. `vote_count` = `get_vote_progress(p_ip_hash, p_voter)` after this vote (anonymous included). Also increments `profiles.vote_count` when `p_voter` is given. |
| `get_vote_progress(p_ip_hash, p_voter?)` | service_role only | The upload-gate number: votes by `p_voter` plus anonymous votes from `p_ip_hash`. Use it for the arena bar, the /upload lock and the `POST /api/welds` 403 check. |
| `claim_anonymous_votes(p_user, p_ip_hash)` | service_role only | On sign-in, sign-up or auth callback, assigns anonymous votes from that IP hash (last 7 days) to the user and adds them to `profiles.vote_count`. Returns the number claimed, or 0 if the hash is blank. |
| `get_matchup(p_exclude?)` | anon, authenticated | 0 or 2 `weld_feed` rows |
| `vote_comment(p_comment, p_value)` | authenticated | -1/0/1 (0 clears). Returns the new comment score. |
| `set_profile_location(...)` | service_role only | |

Errors (`error.message` / `error.code`):

| Function | Message | Code |
|---|---|---|
| `cast_vote` | `rate_limited` | P0001 |
| `cast_vote` | `invalid_ip_hash`, `same_weld` | 22023 |
| `cast_vote` | `profile_not_found`, `weld_not_found` | P0002 |
| `vote_comment` | `not_authenticated` | 28000 |
| `vote_comment` | `invalid_vote_value` | 22023 |
| `vote_comment` | `comment_not_found` | P0002 |
| `set_profile_location`, `claim_anonymous_votes` | `profile_not_found` | P0002 |
| signup trigger | `Invalid username...` / `Username "x" is already taken` | 22023 / 23505 |

GoTrue hides trigger errors: a failed signup comes back as **"Database error saving new user"**. Check availability first with `public_profiles` (`.eq("username", name)`), and validate `^[a-z0-9_]{3,24}$` on the client. The trigger lowercases the name it is given.

## Elo and rate limiting

- Every weld starts at 0 (migration `20261221000000_zero_scores.sql` rebased existing welds by -1000; Elo only depends on differences, so nothing else changed). Scores may be negative. With `E = 1 / (1 + 10^((loser - winner) / 400))`, the winner gains `32 * (1 - E)` and the loser loses the same amount, so the total score is conserved. `wins` and `losses` are incremented.
- Both weld rows are locked `for update` in id order, so concurrent votes cannot lose updates or deadlock.
- Rate limit: 1 vote per 400 ms per `ip:<hash>` and, when signed in, also per `user:<uuid>`, kept in `vote_throttle`. It is a conditional upsert, so concurrent requests cannot both pass. Anonymous voting is allowed. The IP hash is computed server-side by `/api/vote`, and clients cannot call `cast_vote` directly.
- `get_matchup` uses `order by random()` (a full scan). That is fine for thousands of welds, but should be revisited at around 100k.

## Security model

- Supabase grants ALL on new `public` objects to `anon` and `authenticated` by default. The migration revokes everything and grants back only what is needed:
  - `profiles`: SELECT on every column except `location_ip_hash`, `location_lat` and `location_lon`; UPDATE on `username` only (RLS: own row). So `vote_count` and location can't be changed by users, and **`select *` on `profiles` fails for clients**. Use `public_profiles`.
  - `welds`: SELECT for everyone (`id` defaults to `gen_random_uuid()`, but the upload route may supply it); DELETE for the owner. No insert or update: the upload route inserts with the service role after SigLIP.
  - `comments`: SELECT for everyone; INSERT of `(weld_id, user_id, body)` only (`user_id` defaults to `auth.uid()` and must equal it); DELETE for the owner. `score` is written only by `vote_comment`.
  - `comment_votes`: users SELECT their own rows. Writes go through `vote_comment`.
  - `votes`, `vote_throttle`: no client access.
- All views are `security_invoker = true`. They only expose columns that anon can already read, so no security-definer view exists and nothing private (ip hash, lat/lon, other users' comment votes) is reachable.
- All functions are `security definer` with `set search_path = ''` and fully-qualified names. Execute is revoked from `public`, `anon` and `authenticated`, then granted per the table above.
- Storage: bucket `welds` is public, with a 1 MB limit and webp/jpeg/png only. It has a public SELECT policy and no user write policies, so only the service role writes `{user_id}/{weld_id}.webp`.
- Deleting a weld row does **not** delete its storage object. Delete the object with the admin client in the same route if needed.

## Forum (Discuss)

Migration: `supabase/migrations/20261219010000_forum.sql` (after the avatars migration).

- Tables: `forum_categories` (seeded, read-only), `forum_threads` (opening post in `body`), `forum_posts` (replies), `forum_throttle` (no client access).
- Views: `forum_category_feed` (= `ForumCategory`), `forum_thread_feed` (= `ForumThread`), `forum_post_feed` (= `ForumPost`). All `security_invoker`.
- RPC: `forum_hot_threads(p_hours = 48, p_limit = 5)` (anon, authenticated) returns `forum_thread_feed` rows with at least 3 posts (opening post plus replies) in the window, ordered by `(posts + 2 * distinct posters) / (hours since newest post + 2)^1.5`. `p_hours` is clamped to 1..720 and `p_limit` to 1..50.
- Inserts come straight from the browser client. Threads accept `{ category_slug, title, body }` and posts accept `{ thread_id, body }`. `user_id` defaults to `auth.uid()`, and RLS requires it to match. Other columns are not granted. Owners can delete their own rows. Deleting a thread cascades to its replies, and deleting a reply recomputes `reply_count` and `last_post_at`. There is no UPDATE.
- Text is normalised by BEFORE INSERT triggers: CRLF becomes LF, control characters other than tab and newline are dropped, runs of more than 3 blank lines are collapsed to 3, and the text is trimmed. Titles become a single line with whitespace runs collapsed. Lengths are checked after normalisation: title 3–120, body 1–10000.
- Rate limits (atomic upsert on `forum_throttle`): 1 thread per 30 s (`thread:<uuid>`) and 1 reply per 10 s (`reply:<uuid>`) per user. A failed insert rolls back its throttle claim.

Errors on insert:

| Message | Code | Meaning |
|---|---|---|
| `rate_limited` | P0001 | Too soon since your last thread (30 s) or reply (10 s) |
| `invalid_title` | 22023 | Title not 3–120 chars after normalisation |
| `invalid_body` | 22023 | Body empty or over 10000 chars after normalisation |
| `not_authenticated` | 28000 | No user id (normally RLS blocks anon first with 42501) |
| (FK violation) | 23503 | Unknown `category_slug` or deleted thread |
| `unsupported Unicode escape sequence` | 22P05 | Body contained `\u0000` (Postgres text cannot hold NUL) |

## Weekly reset

Migration `20261223000000_weekly_rankings.sql`. Each week ends **Saturday 23:59 America/New_York** (`weekly_reset_state.ends_at`, read by the /rankings countdown). pg_cron job `weldrank-weekly-reset` runs `run_weekly_reset()` every minute; once `ends_at` has passed it:

1. records each user's weekly score (sum of rounded weld scores) in `weekly_results` and adds it to `profiles.cumulative_score` (negative weeks subtract);
2. queues every weld image in `storage_purge_queue` and deletes all welds (cascades to votes, comments, comment_votes);
3. moves `ends_at` to the next Saturday 23:59 New York time.

The Vercel cron `/api/cron/purge-storage` (Sundays 06:00 UTC, needs `CRON_SECRET`) deletes the queued images from the `welds` bucket.

Scores: the score next to a handle in the feed views (`weld_feed.author_score`, `comment_feed.author_score`, forum `author_score` / `last_poster_score`) is the **weekly** score (migration `20261224000000`). `public_profiles.user_score` is the cumulative score and `public_profiles.weekly_score` the weekly one; `user_leaderboard.user_score` is weekly and `.cumulative_score` cumulative.

The upload gate (`get_vote_progress`) uses `profiles.vote_count`, which survives resets, plus unclaimed anonymous votes. Accounts that existed before this migration have `profiles.upload_unlocked = true` and skip the gate; newer accounts cast 10 votes once.

## Duplicate images

Migration `20261226000000_weld_image_hashes.sql`. `POST /api/welds` computes a 256-bit perceptual hash (`src/lib/image-hash.ts`, dHash on the re-encoded image) and calls `claim_weld_image_hash(p_user, p_hash, p_max_distance = 20)` before classifying. The RPC returns null (→ 409) when any stored hash is within 20 bits. Different welds sit ≥ 98 bits apart; re-saved, resized or recompressed copies of one photo sit within ~10. Hashes in `weld_image_hashes` outlive their weld (weekly reset, admin deletes), so a photo can't be reposted later. Only the owner deleting their own weld frees its hash.

## Badges

Migration `20261227000000_badges.sql`. At each weekly reset, before clearing the board, `run_weekly_reset()` awards `badges` rows: `top_welder` for the 3 highest weekly scores (shining badges on the profile) and `best_weld` for the 3 highest-scoring welds ("Best Weld (Week N)", matte; the weld's title and score are kept since the weld is deleted). Places use `rank()`, so ties share a place. Banned users get none. `week_number` counts finished weeks (the week ending 2026-12-19 is Week 1). Public read; profiles show them via `getUserBadges` (`src/app/u/[username]/data.ts`) and `src/components/profile/badges.tsx`.
