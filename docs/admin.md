# Admin moderation

Migration: `supabase/migrations/20261220000000_admin.sql`. Two admins, identified by **auth user id** (never username; users can rename themselves).

## Granting and revoking admins (SQL only)

There is no API, UI or client grant that can change admin membership. `public.admins` has RLS on and no privileges for `anon` / `authenticated`; `service_role` can only `SELECT`. Use a migration or the dashboard SQL editor (runs as `postgres`):

```sql
-- grant
insert into public.admins (user_id, note) values ('<auth user uuid>', '<who>');
-- revoke
delete from public.admins where user_id = '<auth user uuid>';
-- list
select a.user_id, p.username, a.granted_at, a.note
from public.admins a left join public.profiles p on p.id = a.user_id;
```

The migration seeds `cd287aff-…` (edmund) and `0d96a1e0-…` (lord_buttweld). It selects them from `auth.users`, so on a fresh local DB (`supabase db reset`) the seed inserts nothing. Run the insert above once those accounts exist.

## MFA setup (required before any admin action)

1. Sign in as the admin, open the user menu and choose **Admin**, then **Two-factor security** (`/admin/security`).
2. Click **Set up authenticator**, scan the QR code or type the secret, and enter the 6-digit code. This calls `mfa.enroll` and then `mfa.challengeAndVerify`. The current session is now AAL2.
3. Later sessions start at AAL1 (password only). The first admin action opens a **Verify it's you** prompt (`mfa.challenge` + `mfa.verify`), and the session is AAL2 after that. Refreshed tokens keep AAL2.
4. Lost device: in the Dashboard, go to Authentication → Users, open the user and remove the MFA factor. Then enroll again at `/admin/security`.

Project setting: TOTP MFA is on by default for hosted Supabase projects. If you manage auth settings with `supabase config push`, or test locally, add this to `supabase/config.toml`:

```toml
[auth.mfa]
max_enrolled_factors = 10

[auth.mfa.totp]
enroll_enabled = true
verify_enabled = true
```

## What is enforced where

| Rule | Where |
|---|---|
| Admin membership | `public.is_admin()`, checked inside every `admin_*` RPC by `admin_guard()` → `'forbidden'` |
| MFA | `admin_guard()` requires `auth.jwt()->>'aal' = 'aal2'` → `'mfa_required'`. The audit-log RLS also requires AAL2. |
| Audit | Each `admin_*` RPC inserts into `admin_actions` in the same transaction. No client writes. Update, delete and truncate are blocked by triggers, even for `service_role`. |
| Admins can't be banned | `admin_ban_user` → `'cannot_ban_admin'` (covers self-bans too) |
| Banned users can't post | RLS insert policies on `comments`, `forum_threads` and `forum_posts` (`not is_banned()`), plus `BEFORE INSERT` triggers that raise `'banned'` (also on `welds`) |
| Banned users can't vote | `vote_comment` and `cast_vote` raise `'banned'` |
| Banned IPs can't vote anonymously | `cast_vote` rejects `p_voter is null` votes whose `ip_hash` is in `banned_ip_hashes` while that hash's owner is still banned. When a ban ends, its IP hashes stop blocking. |
| Banned users can't rename | profile update policy has `not is_banned()` |
| Upload / avatar | `/api/welds` and `POST /api/profile/avatar` return 403 `{error:"banned"}`. Both fail closed if the check errors. |
| Sign-in blocked | `/api/admin/ban` calls `auth.admin.updateUserById(id, { ban_duration })` with `24h`, `168h`, `720h` or `876000h`. Unban sets `'none'`. The DB flag stays the source of truth: if the Auth call fails, the response has `auth_ban: "failed"` and the error is logged. |
| UI | Admin controls are shown only when `is_admin()` is true (server components use `getAdminViewer()`, client components use `useIsAdmin()`). They are a convenience, not the security boundary. |

API routes (`src/app/api/admin/*`, POST JSON, same-origin only). Each verifies the caller with `getUser()` and calls the RPC with the **user's** client, so `auth.uid()` and `aal` come from their JWT. The service role is used only to remove weld images from storage and for the Auth ban API.

| Route | Body | Success |
|---|---|---|
| `/api/admin/delete` | `{ type: "weld"\|"comment"\|"forum_thread"\|"forum_post", id, reason? }` | `{ ok, storage_removed? }` |
| `/api/admin/ban` | `{ userId, duration: "1d"\|"7d"\|"30d"\|"permanent", reason? }` | `{ ok, banned_until, auth_ban }` |
| `/api/admin/unban` | `{ userId }` | `{ ok, auth_unban }` |

Errors: `forbidden` → 403, `mfa_required` → 401 `{error:"mfa_required"}` (the client opens the step-up prompt and retries), `unauthorized` → 401, `cannot_ban_admin` / `invalid_reason` / `invalid_until` / `invalid_body` → 400, `not_found` → 404.

DB error codes: `forbidden`, `mfa_required`, `banned` and `append_only` are 42501. `cannot_ban_admin` is P0001. `not_found` is P0002. `invalid_reason` and `invalid_until` are 22023.

Known limits: a banned user can still sign up for a new account (with a different email). IP bans only stop **anonymous** votes. Shared IPs (CGNAT, campus) can catch innocent anonymous voters while a ban is active.

## Integrator smoke test (after `supabase db push`)

Run these in the SQL editor. Impersonate a user by setting the JWT claims inside a transaction:

```sql
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '<uid>', 'role', 'authenticated', 'aal', 'aal1')::text, true);
-- statement under test
rollback;
```

- [ ] **AAL1 admin gets `mfa_required`**: an admin uid with `aal: aal1` runs `select public.admin_delete_comment(gen_random_uuid());` and gets `ERROR: mfa_required`. With `aal: aal2` the same call gets `not_found`.
- [ ] **Non-admin gets `forbidden`**: a non-admin uid with `aal: aal2` runs any `admin_*` RPC and gets `forbidden`. `select * from public.admin_actions` returns 0 rows. `select * from public.admins` gets "permission denied".
- [ ] **Banned user insert denied**: ban a test user (`select public.admin_ban_user('<test uid>', 'smoke', now() + interval '1 hour');` as admin + aal2). As the test user, `insert into public.comments (weld_id, user_id, body) values ('<weld>', '<test uid>', 'x');` gets `banned`. The same goes for `forum_threads` and `forum_posts`, and `select public.vote_comment('<comment>', 1::smallint)`. `select is_banned from public.public_profiles where id = '<test uid>'` returns true.
- [ ] **Banned IP anonymous vote denied**: give the test user a vote or a `location_ip_hash` before banning (or `insert into public.banned_ip_hashes values ('<hash>', '<test uid>')` as postgres). As `service_role`, `select * from public.cast_vote('<w1>', '<w2>', '<hash>', null);` gets `banned`. After `admin_unban_user` it succeeds (or is `rate_limited`).
- [ ] **Admin cannot ban admin**: as admin + aal2, `select public.admin_ban_user('<other admin uid>');` and `select public.admin_ban_user('<own uid>');` both get `cannot_ban_admin`.
- [ ] **Audit is append-only**: as postgres, `delete from public.admin_actions;` gets `append_only`.
- [ ] **App flow**: an admin signs in (AAL1) and clicks **Remove** on a comment. The step-up prompt appears, the code is accepted and the comment is gone. The `/admin` audit log shows the action. Ban a test user from `/u/<name>`: their profile shows "Banned", sign-in fails, and `/admin` lists the ban. Unban restores both.
