-- Admin moderation + bans. Runs after the forum migration (20261219010000_forum.sql).
--
-- Security model:
--   * Admins are identified by auth user id in public.admins, NEVER by username (users can
--     rename themselves via `grant update (username)`). admins has RLS on and no grants to
--     anon/authenticated/service_role writes: membership changes only via migrations or the
--     SQL editor (postgres role). service_role may SELECT it (profile "Admin" badge).
--   * Every admin power is a SECURITY DEFINER RPC that starts with public.admin_guard():
--       - caller must be in public.admins            else 'forbidden'    42501
--       - caller's JWT must be AAL2 (TOTP verified)  else 'mfa_required' 42501
--     so a stolen password alone (AAL1 session) cannot moderate. The aal claim is signed by
--     GoTrue and cannot be forged without the JWT secret. The service role has no auth.uid(),
--     so it cannot use these RPCs either (the Next.js routes call them with the USER's JWT).
--   * Every admin RPC appends a row to public.admin_actions (append-only: no client writes,
--     update/delete/truncate blocked by triggers even for service_role). Admins read it via
--     RLS (is_admin() AND aal2).
--   * Bans live on profiles (banned_at / banned_until / ban_reason / banned_by): not readable
--     or writable by clients; public_profiles only exposes a derived boolean is_banned.
--     Enforced in the database:
--       - RLS insert policies on comments / forum_threads / forum_posts and the profile
--         update policy require `not is_banned()`;
--       - BEFORE INSERT triggers on comments / forum_threads / forum_posts / welds raise
--         'banned' 42501 first, so clients get a clear error instead of a generic RLS one
--         (BEFORE ROW triggers run before RLS WITH CHECK);
--       - vote_comment and cast_vote raise 'banned' 42501 for banned users;
--       - cast_vote rejects ANONYMOUS votes from IP hashes in banned_ip_hashes whose owner is
--         still actively banned (so temporary IP bans lapse with the user ban).
--
-- Errors raised here (error.message / error.code):
--   'forbidden'        42501  caller is not an admin
--   'mfa_required'     42501  admin session is not AAL2
--   'banned'           42501  banned user (or banned IP for anonymous votes) tried to write
--   'cannot_ban_admin' P0001  target is an admin (or the caller themself)
--   'not_found'        P0002  target row / profile does not exist
--   'invalid_reason'   22023  reason longer than 500 characters
--   'invalid_until'    22023  p_until is not in the future
--   'append_only'      42501  update/delete/truncate on admin_actions

-- ---------------------------------------------------------------------------
-- Admins
-- ---------------------------------------------------------------------------
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 200)
);
comment on table public.admins is
  'Site admins by auth user id. No client access; change only via migrations / SQL editor.';

alter table public.admins enable row level security;
revoke all on table public.admins from public, anon, authenticated, service_role;
grant select on table public.admins to service_role;
-- No policies: anon/authenticated have no privileges at all; service_role bypasses RLS.

-- Seed. Selecting from auth.users keeps `supabase db reset` working locally where these
-- accounts don't exist (no FK violation); in production both accounts exist.
insert into public.admins (user_id, note)
select u.id, v.note
from (values
  ('cd287aff-133a-4517-b42c-70f0f4a8764f'::uuid, 'edmund'),
  ('0d96a1e0-b532-4f06-bc6e-96d3dc6e5681'::uuid, 'lord_buttweld')
) as v (id, note)
join auth.users u on u.id = v.id
on conflict (user_id) do nothing;

create function public.is_admin(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_uid is not null
     and exists (select 1 from public.admins a where a.user_id = p_uid);
$$;
comment on function public.is_admin(uuid) is 'True when p_uid (default: caller) is in public.admins.';

revoke all on function public.is_admin(uuid) from public, anon, authenticated, service_role;
grant execute on function public.is_admin(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid not null, -- no FK: the log must outlive account deletion
  action text not null check (action in (
    'delete_weld', 'delete_comment', 'delete_forum_thread', 'delete_forum_post',
    'ban_user', 'unban_user')),
  target_type text not null check (target_type in ('weld', 'comment', 'forum_thread', 'forum_post', 'user')),
  target_id uuid not null,
  target_user_id uuid,
  reason text check (reason is null or char_length(reason) <= 500),
  details jsonb not null default '{}'::jsonb, -- snapshot of what was removed / ban terms
  created_at timestamptz not null default now()
);
comment on table public.admin_actions is
  'Append-only admin audit log. Written only by admin_* RPCs; admins (AAL2) can read.';

create index admin_actions_created_idx on public.admin_actions (created_at desc);
create index admin_actions_target_user_idx on public.admin_actions (target_user_id, created_at desc);

alter table public.admin_actions enable row level security;
revoke all on table public.admin_actions from public, anon, authenticated, service_role;
grant select on table public.admin_actions to authenticated, service_role;

create policy "admins read audit log" on public.admin_actions
  for select to authenticated
  using ((select public.is_admin()) and (select auth.jwt() ->> 'aal') = 'aal2');

create function public.admin_actions_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'append_only' using errcode = '42501';
end;
$$;
comment on function public.admin_actions_append_only() is 'Blocks UPDATE/DELETE/TRUNCATE on admin_actions.';
revoke all on function public.admin_actions_append_only() from public, anon, authenticated, service_role;

create trigger admin_actions_no_update_delete
  before update or delete on public.admin_actions
  for each row execute function public.admin_actions_append_only();

create trigger admin_actions_no_truncate
  before truncate on public.admin_actions
  for each statement execute function public.admin_actions_append_only();

-- ---------------------------------------------------------------------------
-- Bans
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column banned_at timestamptz,
  add column banned_until timestamptz, -- null with banned_at set = permanent
  add column ban_reason text check (ban_reason is null or char_length(ban_reason) <= 500),
  add column banned_by uuid,
  add constraint profiles_ban_consistent check (banned_at is not null or banned_until is null);

comment on column public.profiles.banned_at is 'Set by admin_ban_user. Not client-readable or writable.';
comment on column public.profiles.banned_until is 'Ban end; null = permanent (when banned_at is set).';
-- No column grants: anon/authenticated can neither select nor update the ban columns.

create index profiles_banned_idx on public.profiles (banned_at desc) where banned_at is not null;

create function public.is_banned(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.banned_at is not null and (p.banned_until is null or p.banned_until > now())
    from public.profiles p
    where p.id = p_uid
  ), false);
$$;
comment on function public.is_banned(uuid) is
  'True while p_uid (default: caller) has an active ban (banned_at set and banned_until null or future).';

-- anon needs it for public_profiles.is_banned (security_invoker view).
revoke all on function public.is_banned(uuid) from public, anon, authenticated, service_role;
grant execute on function public.is_banned(uuid) to anon, authenticated, service_role;

create table public.banned_ip_hashes (
  ip_hash text primary key check (char_length(ip_hash) between 1 and 256),
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.banned_ip_hashes is
  'IP hashes of banned users (recent votes + profile location). cast_vote rejects anonymous votes from them while the owner is banned. No client access.';

create index banned_ip_hashes_user_idx on public.banned_ip_hashes (user_id);

alter table public.banned_ip_hashes enable row level security;
revoke all on table public.banned_ip_hashes from public, anon, authenticated, service_role;
grant select on table public.banned_ip_hashes to service_role;

-- Clear error for banned writers (fires before RLS WITH CHECK). Uses new.user_id so it also
-- covers service-role inserts (welds from the upload route).
create function public.reject_banned_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_banned(new.user_id) then
    raise exception 'banned' using errcode = '42501';
  end if;
  return new;
end;
$$;
comment on function public.reject_banned_author() is 'BEFORE INSERT: raises ''banned'' when new.user_id is actively banned.';
revoke all on function public.reject_banned_author() from public, anon, authenticated, service_role;

-- Names start with "a_" so they fire before the forum normalise/rate-limit triggers
-- (same-event triggers fire in name order).
create trigger a_reject_banned_author
  before insert on public.comments
  for each row execute function public.reject_banned_author();
create trigger a_reject_banned_author
  before insert on public.forum_threads
  for each row execute function public.reject_banned_author();
create trigger a_reject_banned_author
  before insert on public.forum_posts
  for each row execute function public.reject_banned_author();
create trigger a_reject_banned_author
  before insert on public.welds
  for each row execute function public.reject_banned_author();

-- RLS: banned users cannot insert comments / threads / replies or rename themselves.
drop policy "users insert own comments" on public.comments;
create policy "users insert own comments" on public.comments
  for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select public.is_banned()));

drop policy "users insert own forum threads" on public.forum_threads;
create policy "users insert own forum threads" on public.forum_threads
  for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select public.is_banned()));

drop policy "users insert own forum posts" on public.forum_posts;
create policy "users insert own forum posts" on public.forum_posts
  for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select public.is_banned()));

drop policy "users update own profile" on public.profiles;
create policy "users update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and not (select public.is_banned()));

-- ---------------------------------------------------------------------------
-- public_profiles: append is_banned (append-only column change; order kept)
-- ---------------------------------------------------------------------------
create or replace view public.public_profiles
with (security_invoker = true)
as
select
  p.id,
  p.username,
  p.created_at,
  p.vote_count,
  p.location_city,
  p.location_region,
  p.location_country,
  p.location_updated_at,
  p.avatar_path,
  public.is_banned(p.id) as is_banned
from public.profiles p;
comment on view public.public_profiles is
  'Profile (src/lib/types.ts). Excludes location_ip_hash/lat/lon, avatar_updated_at and ban details (only is_banned).';

-- ---------------------------------------------------------------------------
-- Ban checks in existing RPCs (create or replace keeps grants; signatures unchanged)
-- ---------------------------------------------------------------------------
-- Errors as before, plus 'banned' 42501: p_voter is banned, or an anonymous vote comes from
-- an IP hash recorded for a still-banned user.
create or replace function public.cast_vote(
  p_winner uuid,
  p_loser uuid,
  p_ip_hash text,
  p_voter uuid default null
)
returns table (winner_score double precision, loser_score double precision, vote_count integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  k constant double precision := 32;
  v_w double precision;
  v_l double precision;
  v_delta double precision;
  v_count integer;
  v_locked integer;
  v_key text;
  v_ok integer;
begin
  if p_ip_hash is null or btrim(p_ip_hash) = '' then
    raise exception 'invalid_ip_hash' using errcode = '22023';
  end if;
  if p_winner is null or p_loser is null or p_winner = p_loser then
    raise exception 'same_weld' using errcode = '22023';
  end if;
  if p_voter is not null
     and not exists (select 1 from public.profiles p where p.id = p_voter) then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;

  -- Bans: signed-in banned users, and anonymous votes from a banned user's IP hash.
  if p_voter is not null then
    if public.is_banned(p_voter) then
      raise exception 'banned' using errcode = '42501';
    end if;
  elsif exists (
    select 1 from public.banned_ip_hashes b
    where b.ip_hash = p_ip_hash and public.is_banned(b.user_id)
  ) then
    raise exception 'banned' using errcode = '42501';
  end if;

  -- Atomic rate limit, 1 vote / 400 ms per key. The upsert only "wins" when the
  -- previous vote is old enough; concurrent callers serialise on the key's row lock.
  -- If the user key fails after the ip key succeeded, the exception rolls both back.
  foreach v_key in array
    case when p_voter is null then array['ip:' || p_ip_hash]
         else array['ip:' || p_ip_hash, 'user:' || p_voter::text] end
  loop
    v_ok := null;
    insert into public.vote_throttle as t (key, last_at)
    values (v_key, now())
    on conflict (key) do update
      set last_at = excluded.last_at
      where t.last_at <= now() - interval '400 milliseconds'
    returning 1 into v_ok;
    if v_ok is null then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  end loop;

  -- Lock both welds in id order (deadlock-free) before reading scores.
  select count(*) into v_locked
  from (
    select w.id from public.welds w
    where w.id in (p_winner, p_loser)
    order by w.id
    for update
  ) locked;
  if v_locked <> 2 then
    raise exception 'weld_not_found' using errcode = 'P0002';
  end if;

  select w.score into v_w from public.welds w where w.id = p_winner;
  select w.score into v_l from public.welds w where w.id = p_loser;

  -- Elo, K = 32: delta = K * (1 - expected(winner)).
  v_delta := k * (1 - 1 / (1 + power(10::double precision, (v_l - v_w) / 400)));

  update public.welds w set score = w.score + v_delta, wins = w.wins + 1
  where w.id = p_winner returning w.score into v_w;
  update public.welds w set score = w.score - v_delta, losses = w.losses + 1
  where w.id = p_loser returning w.score into v_l;

  insert into public.votes (voter_id, ip_hash, winner_id, loser_id)
  values (p_voter, p_ip_hash, p_winner, p_loser);

  if p_voter is not null then
    update public.profiles p set vote_count = p.vote_count + 1
    where p.id = p_voter;
  end if;

  -- Upload-gate progress (anonymous votes on this IP included), after this vote.
  v_count := public.get_vote_progress(p_ip_hash, p_voter);

  return query select v_w, v_l, v_count;
end;
$$;

-- Errors: 'not_authenticated' 28000, 'banned' 42501, 'invalid_vote_value' 22023,
--         'comment_not_found' P0002.
create or replace function public.vote_comment(p_comment uuid, p_value smallint)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_score integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if public.is_banned(v_uid) then
    raise exception 'banned' using errcode = '42501';
  end if;
  if p_value is null or p_value not in (-1, 0, 1) then
    raise exception 'invalid_vote_value' using errcode = '22023';
  end if;

  -- Lock the comment so concurrent votes recompute the score serially.
  perform 1 from public.comments c where c.id = p_comment for update;
  if not found then
    raise exception 'comment_not_found' using errcode = 'P0002';
  end if;

  if p_value = 0 then
    delete from public.comment_votes cv
    where cv.comment_id = p_comment and cv.user_id = v_uid;
  else
    insert into public.comment_votes (comment_id, user_id, value)
    values (p_comment, v_uid, p_value)
    on conflict (comment_id, user_id)
    do update set value = excluded.value, created_at = now();
  end if;

  update public.comments c
  set score = coalesce((
    select sum(cv.value)::integer from public.comment_votes cv where cv.comment_id = p_comment
  ), 0)
  where c.id = p_comment
  returning c.score into v_score;

  return v_score;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin helpers (internal: no client execute; called from the definer RPCs below)
-- ---------------------------------------------------------------------------
-- Returns the caller's id when they are an admin on an AAL2 session; raises otherwise.
-- Admin membership is checked first so non-admins always see 'forbidden'.
create function public.admin_guard()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_admin(v_uid) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;
comment on function public.admin_guard() is
  'Raises forbidden (not admin) / mfa_required (not AAL2); returns auth.uid(). Internal.';

create function public.admin_clean_reason(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(p), '');
begin
  if v is not null and char_length(v) > 500 then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  return v;
end;
$$;
comment on function public.admin_clean_reason(text) is 'Trims a moderation reason (blank -> null, max 500). Internal.';

revoke all on function public.admin_guard() from public, anon, authenticated, service_role;
revoke all on function public.admin_clean_reason(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Admin RPCs (authenticated only; every one calls admin_guard() first)
-- ---------------------------------------------------------------------------

-- Deletes a weld (cascades its comments and votes). Returns image_path; the caller removes
-- the storage object with the service role.
create function public.admin_delete_weld(p_weld uuid, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.admin_guard();
  v_reason text := public.admin_clean_reason(p_reason);
  v_path text;
  v_owner uuid;
  v_title text;
begin
  delete from public.welds w
  where w.id = p_weld
  returning w.image_path, w.user_id, w.title into v_path, v_owner, v_title;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  insert into public.admin_actions (admin_id, action, target_type, target_id, target_user_id, reason, details)
  values (v_admin, 'delete_weld', 'weld', p_weld, v_owner, v_reason,
          jsonb_build_object('title', v_title, 'image_path', v_path));

  return v_path;
end;
$$;
comment on function public.admin_delete_weld(uuid, text) is
  'Admin (AAL2): delete any weld, audit it, return image_path for storage cleanup.';

create function public.admin_delete_comment(p_comment uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.admin_guard();
  v_reason text := public.admin_clean_reason(p_reason);
  v_owner uuid;
  v_weld uuid;
  v_body text;
begin
  delete from public.comments c
  where c.id = p_comment
  returning c.user_id, c.weld_id, c.body into v_owner, v_weld, v_body;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  insert into public.admin_actions (admin_id, action, target_type, target_id, target_user_id, reason, details)
  values (v_admin, 'delete_comment', 'comment', p_comment, v_owner, v_reason,
          jsonb_build_object('weld_id', v_weld, 'body', left(v_body, 500)));
end;
$$;
comment on function public.admin_delete_comment(uuid, text) is 'Admin (AAL2): delete any weld comment, audited.';

-- Deletes a forum thread; its replies cascade.
create function public.admin_delete_forum_thread(p_thread uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.admin_guard();
  v_reason text := public.admin_clean_reason(p_reason);
  v_owner uuid;
  v_title text;
  v_category text;
  v_body text;
  v_replies integer;
begin
  delete from public.forum_threads t
  where t.id = p_thread
  returning t.user_id, t.title, t.category_slug, t.body, t.reply_count
    into v_owner, v_title, v_category, v_body, v_replies;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  insert into public.admin_actions (admin_id, action, target_type, target_id, target_user_id, reason, details)
  values (v_admin, 'delete_forum_thread', 'forum_thread', p_thread, v_owner, v_reason,
          jsonb_build_object('title', v_title, 'category_slug', v_category,
                             'reply_count', v_replies, 'body', left(v_body, 500)));
end;
$$;
comment on function public.admin_delete_forum_thread(uuid, text) is
  'Admin (AAL2): delete any forum thread (replies cascade), audited.';

create function public.admin_delete_forum_post(p_post uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.admin_guard();
  v_reason text := public.admin_clean_reason(p_reason);
  v_owner uuid;
  v_thread uuid;
  v_body text;
begin
  delete from public.forum_posts fp
  where fp.id = p_post
  returning fp.user_id, fp.thread_id, fp.body into v_owner, v_thread, v_body;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  insert into public.admin_actions (admin_id, action, target_type, target_id, target_user_id, reason, details)
  values (v_admin, 'delete_forum_post', 'forum_post', p_post, v_owner, v_reason,
          jsonb_build_object('thread_id', v_thread, 'body', left(v_body, 500)));
end;
$$;
comment on function public.admin_delete_forum_post(uuid, text) is 'Admin (AAL2): delete any forum reply, audited.';

-- Bans p_user until p_until (null = permanent) and records their IP hashes (votes in the
-- last 30 days + profile location hash). Re-banning updates the terms.
-- Returns { banned_until, ip_hash_count }.
create function public.admin_ban_user(p_user uuid, p_reason text default null, p_until timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.admin_guard();
  v_reason text := public.admin_clean_reason(p_reason);
  v_hashes integer;
begin
  if p_user is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_user = v_admin or public.is_admin(p_user) then
    raise exception 'cannot_ban_admin' using errcode = 'P0001';
  end if;
  if p_until is not null and p_until <= now() then
    raise exception 'invalid_until' using errcode = '22023';
  end if;

  update public.profiles p
  set banned_at = now(),
      banned_until = p_until,
      ban_reason = v_reason,
      banned_by = v_admin
  where p.id = p_user;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- An existing hash stays with its current owner while that owner is still banned.
  insert into public.banned_ip_hashes as b (ip_hash, user_id)
  select distinct h.ip_hash, p_user
  from (
    select v.ip_hash
    from public.votes v
    where v.voter_id = p_user
      and v.created_at > now() - interval '30 days'
    union
    select p.location_ip_hash
    from public.profiles p
    where p.id = p_user
      and p.location_ip_hash is not null
  ) h
  where h.ip_hash is not null and btrim(h.ip_hash) <> ''
  on conflict (ip_hash) do update
    set user_id = excluded.user_id, created_at = now()
    where b.user_id = excluded.user_id or not public.is_banned(b.user_id);

  select count(*)::integer into v_hashes
  from public.banned_ip_hashes b
  where b.user_id = p_user;

  insert into public.admin_actions (admin_id, action, target_type, target_id, target_user_id, reason, details)
  values (v_admin, 'ban_user', 'user', p_user, p_user, v_reason,
          jsonb_build_object('banned_until', p_until, 'ip_hash_count', v_hashes));

  return jsonb_build_object('banned_until', p_until, 'ip_hash_count', v_hashes);
end;
$$;
comment on function public.admin_ban_user(uuid, text, timestamptz) is
  'Admin (AAL2): ban a non-admin user (p_until null = permanent), record their IP hashes, audited.';

create function public.admin_unban_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.admin_guard();
  v_was_banned boolean;
  v_until timestamptz;
begin
  select public.is_banned(p.id), p.banned_until into v_was_banned, v_until
  from public.profiles p
  where p.id = p_user
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  update public.profiles p
  set banned_at = null, banned_until = null, ban_reason = null, banned_by = null
  where p.id = p_user;

  delete from public.banned_ip_hashes b where b.user_id = p_user;

  insert into public.admin_actions (admin_id, action, target_type, target_id, target_user_id, reason, details)
  values (v_admin, 'unban_user', 'user', p_user, p_user, null,
          jsonb_build_object('was_banned', v_was_banned, 'previous_banned_until', v_until));
end;
$$;
comment on function public.admin_unban_user(uuid) is 'Admin (AAL2): lift a ban and drop the user''s banned IP hashes, audited.';

-- Currently banned users for the /admin page.
create function public.admin_list_bans()
returns table (
  user_id uuid,
  username text,
  banned_at timestamptz,
  banned_until timestamptz,
  ban_reason text,
  banned_by uuid,
  banned_by_username text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_guard();
  return query
  select p.id, p.username::text, p.banned_at, p.banned_until, p.ban_reason, p.banned_by, bp.username::text
  from public.profiles p
  left join public.profiles bp on bp.id = p.banned_by
  where p.banned_at is not null
    and (p.banned_until is null or p.banned_until > now())
  order by p.banned_at desc
  limit 500;
end;
$$;
comment on function public.admin_list_bans() is 'Admin (AAL2): currently banned users with ban terms.';

revoke all on function public.admin_delete_weld(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.admin_delete_comment(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.admin_delete_forum_thread(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.admin_delete_forum_post(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.admin_ban_user(uuid, text, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.admin_unban_user(uuid) from public, anon, authenticated, service_role;
revoke all on function public.admin_list_bans() from public, anon, authenticated, service_role;

grant execute on function public.admin_delete_weld(uuid, text) to authenticated;
grant execute on function public.admin_delete_comment(uuid, text) to authenticated;
grant execute on function public.admin_delete_forum_thread(uuid, text) to authenticated;
grant execute on function public.admin_delete_forum_post(uuid, text) to authenticated;
grant execute on function public.admin_ban_user(uuid, text, timestamptz) to authenticated;
grant execute on function public.admin_unban_user(uuid) to authenticated;
grant execute on function public.admin_list_bans() to authenticated;
