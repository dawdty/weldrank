-- Welderrank initial schema.
-- Source of truth for CONTRACT.md "Database". Mirror any change in src/lib/database.types.ts.
--
-- Security model in one paragraph:
--   * Every public table has RLS on. Supabase's default privileges grant ALL on new
--     public objects to anon/authenticated, so each object below starts with
--     `revoke all ... from anon, authenticated` and then grants back exactly what is needed.
--   * Column-level grants protect sensitive / server-maintained columns:
--       - profiles: location_ip_hash/lat/lon are not selectable; only `username` is updatable.
--       - welds: read-only for users (inserts come from the service role after SigLIP).
--       - comments: users may insert (weld_id, user_id, body) only; `score` is RPC-maintained.
--   * votes / vote_throttle have no client access. All writes to votes, comment_votes,
--     scores, vote_count and location go through SECURITY DEFINER functions with
--     `set search_path = ''` and fully-qualified names.
--   * All three views are security_invoker = true: everything they expose is already
--     readable by anon under RLS + column grants, so no security-definer view is needed.

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username extensions.citext not null unique
    -- citext's own `~` is case-insensitive, so test the text value to force lowercase.
    constraint profiles_username_format check (username::text ~ '^[a-z0-9_]{3,24}$'),
  created_at timestamptz not null default now(),
  vote_count integer not null default 0 check (vote_count >= 0),
  location_city text,
  location_region text,
  location_country text,
  location_lat double precision check (location_lat is null or location_lat between -90 and 90),
  location_lon double precision check (location_lon is null or location_lon between -180 and 180),
  location_ip_hash text,
  location_updated_at timestamptz
);
comment on table public.profiles is
  'One row per auth user (created by handle_new_user). Read through public_profiles; location_ip_hash/lat/lon are not granted to clients.';

create table public.welds (
  id uuid primary key default gen_random_uuid(), -- upload route may supply its own id
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80 and char_length(title) <= 80),
  image_path text not null unique,
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  bytes integer check (bytes is null or bytes between 1 and 1000000),
  score double precision not null default 1000,
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  tags text[] not null default '{}',
  weld_confidence real check (weld_confidence is null or weld_confidence between 0 and 1),
  created_at timestamptz not null default now()
);
comment on table public.welds is
  'Uploaded welds. Inserted only by the service role (upload route, after SigLIP). score/wins/losses maintained by cast_vote.';

-- One btree serves both "best first" (desc) and "worst first" (asc) scans.
create index welds_score_idx on public.welds (score desc);
create index welds_created_at_idx on public.welds (created_at desc);
create index welds_user_id_idx on public.welds (user_id, created_at desc);

create table public.votes (
  id bigint generated always as identity primary key,
  voter_id uuid references public.profiles (id) on delete set null, -- null = anonymous
  ip_hash text not null check (char_length(ip_hash) between 1 and 256),
  winner_id uuid not null references public.welds (id) on delete cascade,
  loser_id uuid not null references public.welds (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (winner_id <> loser_id)
);
comment on table public.votes is 'Arena vote log. No client access; written by cast_vote (service role).';

create index votes_ip_hash_idx on public.votes (ip_hash, created_at desc);
create index votes_voter_idx on public.votes (voter_id);
-- get_vote_progress / claim_anonymous_votes look up anonymous votes by IP hash.
create index votes_anon_ip_hash_idx on public.votes (ip_hash) where voter_id is null;
create index votes_winner_idx on public.votes (winner_id);
create index votes_loser_idx on public.votes (loser_id);

create table public.vote_throttle (
  key text primary key, -- 'ip:<hash>' or 'user:<uuid>'
  last_at timestamptz not null
);
comment on table public.vote_throttle is 'Last vote time per rate-limit key. No client access; maintained by cast_vote.';

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  weld_id uuid not null references public.welds (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000 and char_length(body) <= 1000),
  score integer not null default 0,
  created_at timestamptz not null default now()
);
comment on table public.comments is 'Comments on welds. score is maintained by vote_comment.';

create index comments_weld_score_idx on public.comments (weld_id, score desc, created_at desc);
create index comments_weld_created_idx on public.comments (weld_id, created_at desc);
create index comments_user_idx on public.comments (user_id);

create table public.comment_votes (
  comment_id uuid not null references public.comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
comment on table public.comment_votes is 'Per-user comment votes. Users read their own; written by vote_comment.';

create index comment_votes_user_idx on public.comment_votes (user_id);

-- ---------------------------------------------------------------------------
-- RLS + privileges
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.welds enable row level security;
alter table public.votes enable row level security;
alter table public.vote_throttle enable row level security;
alter table public.comments enable row level security;
alter table public.comment_votes enable row level security;

revoke all on table public.profiles, public.welds, public.votes, public.vote_throttle,
                    public.comments, public.comment_votes
  from public, anon, authenticated;
grant all on table public.profiles, public.welds, public.votes, public.vote_throttle,
                   public.comments, public.comment_votes
  to service_role;

-- profiles: every column except location_ip_hash / location_lat / location_lon.
-- (Clients cannot `select *` from profiles; use the public_profiles view.)
grant select (id, username, created_at, vote_count,
              location_city, location_region, location_country, location_updated_at)
  on public.profiles to anon, authenticated;
-- The only user-editable column. vote_count / location_* are RPC-only.
grant update (username) on public.profiles to authenticated;

create policy "profiles are public" on public.profiles
  for select to anon, authenticated using (true);
create policy "users update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- welds: public read, owner delete, no user insert/update.
grant select on public.welds to anon, authenticated;
grant delete on public.welds to authenticated;

create policy "welds are public" on public.welds
  for select to anon, authenticated using (true);
create policy "owners delete own welds" on public.welds
  for delete to authenticated using (user_id = (select auth.uid()));

-- votes, vote_throttle: no client access at all (RLS on, no policies, no grants).

-- comments: public read, authenticated insert own, owner delete.
grant select on public.comments to anon, authenticated;
grant insert (weld_id, user_id, body) on public.comments to authenticated;
grant delete on public.comments to authenticated;

create policy "comments are public" on public.comments
  for select to anon, authenticated using (true);
create policy "users insert own comments" on public.comments
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners delete own comments" on public.comments
  for delete to authenticated using (user_id = (select auth.uid()));

-- comment_votes: users read their own only.
grant select on public.comment_votes to authenticated;

create policy "users read own comment votes" on public.comment_votes
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- New-user trigger
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
begin
  if v_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Invalid username: use 3-24 characters a-z, 0-9 or _'
      using errcode = '22023';
  end if;

  begin
    insert into public.profiles (id, username) values (new.id, v_username);
  exception when unique_violation then
    raise exception 'Username "%" is already taken', v_username
      using errcode = '23505';
  end;

  return new;
end;
$$;
comment on function public.handle_new_user() is
  'Creates public.profiles from raw_user_meta_data.username. GoTrue surfaces trigger errors to the client only as "Database error saving new user".';

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Views (security_invoker: callers' RLS + column grants apply; all exposed
-- columns are already public, so anon can read them).
-- ---------------------------------------------------------------------------
create view public.public_profiles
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
  p.location_updated_at
from public.profiles p;
comment on view public.public_profiles is 'Profile (src/lib/types.ts). Excludes location_ip_hash/lat/lon.';

create view public.weld_feed
with (security_invoker = true)
as
select
  w.id,
  w.user_id,
  p.username,
  w.title,
  w.image_path,
  w.width,
  w.height,
  w.score,
  w.wins,
  w.losses,
  w.tags,
  w.weld_confidence,
  w.created_at,
  cc.comment_count,
  tc.body as top_comment_body,
  tc.score as top_comment_score,
  tc.username as top_comment_username
from public.welds w
join public.profiles p on p.id = w.user_id
cross join lateral (
  select count(*)::integer as comment_count
  from public.comments c
  where c.weld_id = w.id
) cc
left join lateral (
  select c.body, c.score, cp.username
  from public.comments c
  join public.profiles cp on cp.id = c.user_id
  where c.weld_id = w.id
  order by c.score desc, c.created_at desc
  limit 1
) tc on true;
comment on view public.weld_feed is
  'WeldWithMeta (src/lib/types.ts): weld + author username + comment count + top comment (highest score, ties newest).';

create view public.comment_feed
with (security_invoker = true)
as
select
  c.id,
  c.weld_id,
  c.user_id,
  p.username,
  c.body,
  c.score,
  c.created_at,
  w.title as weld_title
from public.comments c
join public.profiles p on p.id = c.user_id
join public.welds w on w.id = c.weld_id;
comment on view public.comment_feed is 'CommentWithMeta (src/lib/types.ts).';

-- Simple views are auto-updatable; make them strictly read-only for clients.
revoke all on table public.public_profiles, public.weld_feed, public.comment_feed
  from public, anon, authenticated;
grant select on table public.public_profiles, public.weld_feed, public.comment_feed
  to anon, authenticated;
grant all on table public.public_profiles, public.weld_feed, public.comment_feed
  to service_role;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Upload-gate progress: the caller's own votes plus anonymous votes from this IP hash.
-- service_role only (the IP hash is computed server-side). Used by the arena bar,
-- the /upload lock and the POST /api/welds 403 check.
create function public.get_vote_progress(p_ip_hash text, p_voter uuid default null)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.votes v
  where v.voter_id = p_voter
     or (v.voter_id is null and v.ip_hash = p_ip_hash);
$$;
comment on function public.get_vote_progress(text, uuid) is
  'Votes counting toward the 10-vote upload gate: votes by p_voter plus anonymous votes from p_ip_hash. service_role only.';

revoke all on function public.get_vote_progress(text, uuid) from public, anon, authenticated;
grant execute on function public.get_vote_progress(text, uuid) to service_role;

-- Attach recent anonymous votes from this IP hash to a user (on sign-in / sign-up /
-- auth callback) so progress follows the account. Returns the number claimed.
-- service_role only. Error: 'profile_not_found' P0002.
create function public.claim_anonymous_votes(p_user uuid, p_ip_hash text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed integer;
begin
  if p_user is null
     or not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
  if p_ip_hash is null or btrim(p_ip_hash) = '' then
    return 0;
  end if;

  update public.votes v
  set voter_id = p_user
  where v.voter_id is null
    and v.ip_hash = p_ip_hash
    and v.created_at > now() - interval '7 days';
  get diagnostics v_claimed = row_count;

  if v_claimed > 0 then
    update public.profiles p
    set vote_count = p.vote_count + v_claimed
    where p.id = p_user;
  end if;

  return v_claimed;
end;
$$;
comment on function public.claim_anonymous_votes(uuid, text) is
  'Assigns anonymous votes from p_ip_hash (last 7 days) to p_user and adds them to vote_count. service_role only.';

revoke all on function public.claim_anonymous_votes(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_anonymous_votes(uuid, text) to service_role;

-- Arena vote. service_role only: POST /api/vote hashes the client IP server-side and
-- passes the signed-in user's id (or null for anonymous voters).
-- Errors (error.message / error.code via supabase-js):
--   'rate_limited'       P0001  more than 1 vote per 0.4 s for this IP hash or user
--   'invalid_ip_hash'    22023  p_ip_hash null/blank
--   'same_weld'          22023  winner/loser null or equal
--   'profile_not_found'  P0002  p_voter given but no such profile
--   'weld_not_found'     P0002  winner or loser does not exist
create function public.cast_vote(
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
comment on function public.cast_vote(uuid, uuid, text, uuid) is
  'Arena vote (service_role only): Elo K=32, wins/losses++, logs vote, increments voter vote_count, returns get_vote_progress. 1 vote / 0.4 s per IP hash and per user.';

revoke all on function public.cast_vote(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.cast_vote(uuid, uuid, text, uuid) to service_role;

-- Returns 0 or 2 rows: first a random weld, then a random one of the 10 closest in score.
-- Ids in p_exclude are avoided when enough other welds exist.
-- (order by random() scans welds; fine at this scale, revisit past ~100k welds.)
create function public.get_matchup(p_exclude uuid[] default '{}')
returns setof public.weld_feed
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ex uuid[] := coalesce(p_exclude, '{}');
  v_first uuid;
  v_first_score double precision;
  v_second uuid;
begin
  select w.id, w.score into v_first, v_first_score
  from public.welds w
  where not (w.id = any (v_ex))
  order by random()
  limit 1;

  if v_first is null then
    select w.id, w.score into v_first, v_first_score
    from public.welds w
    order by random()
    limit 1;
  end if;

  if v_first is null then
    return;
  end if;

  select n.id into v_second
  from (
    select w.id
    from public.welds w
    where w.id <> v_first and not (w.id = any (v_ex))
    order by abs(w.score - v_first_score)
    limit 10
  ) n
  order by random()
  limit 1;

  if v_second is null then
    select n.id into v_second
    from (
      select w.id
      from public.welds w
      where w.id <> v_first
      order by abs(w.score - v_first_score)
      limit 10
    ) n
    order by random()
    limit 1;
  end if;

  if v_second is null then
    return; -- fewer than 2 welds
  end if;

  return query select f.* from public.weld_feed f where f.id = v_first;
  return query select f.* from public.weld_feed f where f.id = v_second;
end;
$$;
comment on function public.get_matchup(uuid[]) is
  'Two distinct welds (weld_feed rows) for the arena; empty if fewer than 2 welds exist.';

revoke all on function public.get_matchup(uuid[]) from public, anon, authenticated;
grant execute on function public.get_matchup(uuid[]) to anon, authenticated, service_role;

-- Errors: 'not_authenticated' 28000, 'invalid_vote_value' 22023, 'comment_not_found' P0002.
create function public.vote_comment(p_comment uuid, p_value smallint)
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
comment on function public.vote_comment(uuid, smallint) is
  'Set caller''s vote on a comment (-1/1, 0 clears); returns the recomputed comment score.';

revoke all on function public.vote_comment(uuid, smallint) from public, anon, authenticated;
grant execute on function public.vote_comment(uuid, smallint) to authenticated, service_role;

-- Service role only (called by POST /api/profile/location). Error: 'profile_not_found' P0002.
create function public.set_profile_location(
  p_user uuid,
  p_city text,
  p_region text,
  p_country text,
  p_lat double precision,
  p_lon double precision,
  p_ip_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles p
  set location_city = nullif(btrim(p_city), ''),
      location_region = nullif(btrim(p_region), ''),
      location_country = nullif(btrim(p_country), ''),
      location_lat = p_lat,
      location_lon = p_lon,
      location_ip_hash = p_ip_hash,
      location_updated_at = now()
  where p.id = p_user;

  if not found then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
end;
$$;
comment on function public.set_profile_location(uuid, text, text, text, double precision, double precision, text) is
  'Stores coarse geo for a user. service_role only.';

revoke all on function public.set_profile_location(uuid, text, text, text, double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function public.set_profile_location(uuid, text, text, text, double precision, double precision, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- Storage: public `welds` bucket. Objects are `{user_id}/{weld_id}.webp`.
-- Writes are service-role only (bypasses RLS), so there are deliberately no
-- insert/update/delete policies for users.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('welds', 'welds', true, 1000000, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "weld images are public" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'welds');
