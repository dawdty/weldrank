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

- Every weld starts at 1000. With `E = 1 / (1 + 10^((loser - winner) / 400))`, the winner gains `32 * (1 - E)` and the loser loses the same amount, so the total score is conserved. `wins` and `losses` are incremented.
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
