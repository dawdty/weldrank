-- Discuss forum (CONTRACT.md "Round 2" → "Forum"). Runs after 20261219000000_avatars.sql
-- (uses profiles.avatar_path, which that migration grants to anon/authenticated).
--
-- Security model (same pattern as the init migration):
--   * RLS on every table; `revoke all` from anon/authenticated first (Supabase default
--     privileges grant ALL on new objects), then grant back exactly what is needed.
--   * forum_threads: clients may INSERT (category_slug, user_id, title, body) only;
--     forum_posts: (thread_id, user_id, body) only. id / created_at / last_post_at /
--     reply_count are not client-settable. user_id defaults to auth.uid() and RLS requires
--     it to equal auth.uid(). Owner may DELETE own rows. No UPDATE grant (no edits in v1).
--   * reply_count / last_post_at are maintained by SECURITY DEFINER triggers on forum_posts.
--   * Rate limits live in forum_throttle (no client access), claimed by an atomic conditional
--     upsert in BEFORE INSERT triggers, exactly like cast_vote's vote_throttle:
--       'thread:<uuid>' 1 / 60 s, 'reply:<uuid>' 1 / 10 s.  Error: 'rate_limited' P0001.
--     A failed insert (constraint, FK) rolls back the throttle claim with it.
--   * Text only. BEFORE INSERT triggers normalise text: CRLF/CR → LF, other control
--     characters removed (tab/newline kept), more than 3 consecutive blank lines collapsed
--     to 3, leading/trailing whitespace trimmed; titles are single-line (all whitespace runs
--     → one space). NUL can never reach a text column (Postgres rejects it: PostgREST
--     returns 22P05 "unsupported Unicode escape sequence" for "\u0000").
--     Errors: 'invalid_title' / 'invalid_body' 22023 (length out of range after
--     normalisation); CHECK constraints are a backstop.
--   * Views are security_invoker = true; everything they expose is public already.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.forum_categories (
  slug text primary key check (slug ~ '^[a-z0-9-]{1,40}$'),
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 200),
  sort_order integer not null unique
);
comment on table public.forum_categories is
  'Forum categories (seeded). Read-only for clients; ascending sort_order = most used first.';

insert into public.forum_categories (slug, name, description, sort_order) values
  ('welding',       'Welding',                  'Technique, settings, troubleshooting',          1),
  ('gear',          'Gear & Equipment',         'Machines, consumables, PPE',                    2),
  ('jobs',          'Jobs & Careers',           'Openings, pay, unions, career advice',          3),
  ('projects',      'Projects & Fabrication',   'Builds, design, metal art',                     4),
  ('certification', 'Certification & Training', 'Tests, codes, schools',                         5),
  ('safety',        'Safety',                   'Fumes, PPE, shop safety',                       6),
  ('off-topic',     'Off-topic',                '',                                              7),
  ('support',       'Site Support',             'Bugs, feedback, account help',                  8);

create table public.forum_threads (
  id uuid primary key default gen_random_uuid(),
  category_slug text not null references public.forum_categories (slug) on update cascade on delete restrict,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  last_post_at timestamptz not null default now(),
  reply_count integer not null default 0 check (reply_count >= 0)
);
comment on table public.forum_threads is
  'Forum threads; body is the opening post (plain text). reply_count/last_post_at maintained by forum_posts triggers.';

create index forum_threads_category_last_post_idx on public.forum_threads (category_slug, last_post_at desc);
create index forum_threads_last_post_idx on public.forum_threads (last_post_at desc);
create index forum_threads_user_idx on public.forum_threads (user_id);

create table public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.forum_threads (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now()
);
comment on table public.forum_posts is 'Forum replies (the opening post lives on forum_threads.body).';

create index forum_posts_thread_created_idx on public.forum_posts (thread_id, created_at);
create index forum_posts_created_idx on public.forum_posts (created_at);
create index forum_posts_user_idx on public.forum_posts (user_id);

create table public.forum_throttle (
  key text primary key, -- 'thread:<uuid>' or 'reply:<uuid>'
  last_at timestamptz not null
);
comment on table public.forum_throttle is
  'Last forum post time per rate-limit key. No client access; maintained by forum insert triggers.';

-- ---------------------------------------------------------------------------
-- RLS + privileges
-- ---------------------------------------------------------------------------
alter table public.forum_categories enable row level security;
alter table public.forum_threads enable row level security;
alter table public.forum_posts enable row level security;
alter table public.forum_throttle enable row level security;

revoke all on table public.forum_categories, public.forum_threads, public.forum_posts,
                    public.forum_throttle
  from public, anon, authenticated;
grant all on table public.forum_categories, public.forum_threads, public.forum_posts,
                   public.forum_throttle
  to service_role;

-- forum_categories: read-only.
grant select on public.forum_categories to anon, authenticated;
create policy "forum categories are public" on public.forum_categories
  for select to anon, authenticated using (true);

-- forum_threads: public read, authenticated insert own, owner delete.
grant select on public.forum_threads to anon, authenticated;
grant insert (category_slug, user_id, title, body) on public.forum_threads to authenticated;
grant delete on public.forum_threads to authenticated;

create policy "forum threads are public" on public.forum_threads
  for select to anon, authenticated using (true);
create policy "users insert own forum threads" on public.forum_threads
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners delete own forum threads" on public.forum_threads
  for delete to authenticated using (user_id = (select auth.uid()));

-- forum_posts: public read, authenticated insert own, owner delete.
grant select on public.forum_posts to anon, authenticated;
grant insert (thread_id, user_id, body) on public.forum_posts to authenticated;
grant delete on public.forum_posts to authenticated;

create policy "forum posts are public" on public.forum_posts
  for select to anon, authenticated using (true);
create policy "users insert own forum posts" on public.forum_posts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners delete own forum posts" on public.forum_posts
  for delete to authenticated using (user_id = (select auth.uid()));

-- forum_throttle: no client access (RLS on, no policies, no grants).

-- ---------------------------------------------------------------------------
-- Text normalisation (pure helpers)
-- ---------------------------------------------------------------------------

-- Multi-line body: CRLF/CR → LF, drop control chars except tab/LF, collapse runs of more
-- than 3 blank lines (lines of only spaces/tabs count as blank) to 3, trim both ends.
create function public.forum_clean_body(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
           regexp_replace(
             regexp_replace(
               regexp_replace(p, '\r\n?', E'\n', 'g'),
               '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'),
             '\n([[:blank:]]*\n){4,}', E'\n\n\n\n', 'g'),
           '^\s+|\s+$', '', 'g');
$$;
comment on function public.forum_clean_body(text) is
  'Forum body normaliser: LF line endings, no control chars, <= 3 consecutive blank lines, trimmed.';

-- Single-line title: drop control chars, every whitespace run → one space, trim.
create function public.forum_clean_title(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
           regexp_replace(
             regexp_replace(p, '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]', ' ', 'g'),
             '\s+', ' ', 'g'),
           '^ | $', '', 'g');
$$;
comment on function public.forum_clean_title(text) is
  'Forum title normaliser: single line, whitespace runs collapsed, trimmed.';

revoke all on function public.forum_clean_body(text) from public, anon, authenticated;
revoke all on function public.forum_clean_title(text) from public, anon, authenticated;
grant execute on function public.forum_clean_body(text), public.forum_clean_title(text) to service_role;

-- ---------------------------------------------------------------------------
-- Insert triggers: normalise, force derived columns, rate limit
-- ---------------------------------------------------------------------------
-- Errors: 'not_authenticated' 28000, 'invalid_title' / 'invalid_body' 22023,
--         'rate_limited' P0001 (more than 1 new thread per 60 s per user).
create function public.forum_threads_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok integer;
begin
  if new.user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  new.title := public.forum_clean_title(new.title);
  new.body := public.forum_clean_body(new.body);
  if new.title is null or char_length(new.title) not between 3 and 120 then
    raise exception 'invalid_title' using errcode = '22023';
  end if;
  if new.body is null or char_length(new.body) not between 1 and 10000 then
    raise exception 'invalid_body' using errcode = '22023';
  end if;

  -- Derived columns: a new thread has no replies and its last post is the opening post.
  new.reply_count := 0;
  new.last_post_at := new.created_at;

  -- Atomic rate limit (concurrent inserts serialise on the key's row lock).
  insert into public.forum_throttle as t (key, last_at)
  values ('thread:' || new.user_id::text, now())
  on conflict (key) do update
    set last_at = excluded.last_at
    where t.last_at <= now() - interval '60 seconds'
  returning 1 into v_ok;
  if v_ok is null then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  return new;
end;
$$;
comment on function public.forum_threads_before_insert() is
  'Normalises title/body, sets reply_count=0 and last_post_at=created_at, rate-limits 1 thread / 60 s per user.';

-- Errors: 'not_authenticated' 28000, 'invalid_body' 22023,
--         'rate_limited' P0001 (more than 1 reply per 10 s per user).
create function public.forum_posts_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok integer;
begin
  if new.user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  new.body := public.forum_clean_body(new.body);
  if new.body is null or char_length(new.body) not between 1 and 10000 then
    raise exception 'invalid_body' using errcode = '22023';
  end if;

  insert into public.forum_throttle as t (key, last_at)
  values ('reply:' || new.user_id::text, now())
  on conflict (key) do update
    set last_at = excluded.last_at
    where t.last_at <= now() - interval '10 seconds'
  returning 1 into v_ok;
  if v_ok is null then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  return new;
end;
$$;
comment on function public.forum_posts_before_insert() is
  'Normalises reply body, rate-limits 1 reply / 10 s per user.';

-- After a reply is inserted: bump the thread's counters. A single UPDATE is atomic
-- under the row lock, so concurrent replies cannot lose increments.
create function public.forum_posts_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.forum_threads t
  set reply_count = t.reply_count + 1,
      last_post_at = greatest(t.last_post_at, new.created_at)
  where t.id = new.thread_id;
  return null;
end;
$$;
comment on function public.forum_posts_after_insert() is
  'reply_count + 1 and last_post_at = newest post time on the parent thread.';

-- After a reply is deleted: recompute from the remaining replies. The thread row is
-- locked first so the recount (a new statement, hence a fresh snapshot) sees every
-- concurrently committed reply. When the thread itself is being deleted (cascade),
-- the row is already gone and this is a no-op.
create function public.forum_posts_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.forum_threads t where t.id = old.thread_id for no key update;
  if not found then
    return null;
  end if;

  update public.forum_threads t
  set reply_count = (
        select count(*)::integer from public.forum_posts p where p.thread_id = old.thread_id),
      last_post_at = coalesce(
        (select max(p.created_at) from public.forum_posts p where p.thread_id = old.thread_id),
        t.created_at)
  where t.id = old.thread_id;
  return null;
end;
$$;
comment on function public.forum_posts_after_delete() is
  'Recomputes reply_count and last_post_at (newest remaining reply, else thread created_at).';

revoke all on function public.forum_threads_before_insert() from public, anon, authenticated;
revoke all on function public.forum_posts_before_insert() from public, anon, authenticated;
revoke all on function public.forum_posts_after_insert() from public, anon, authenticated;
revoke all on function public.forum_posts_after_delete() from public, anon, authenticated;

create trigger forum_threads_before_insert
  before insert on public.forum_threads
  for each row execute function public.forum_threads_before_insert();

create trigger forum_posts_before_insert
  before insert on public.forum_posts
  for each row execute function public.forum_posts_before_insert();

create trigger forum_posts_after_insert
  after insert on public.forum_posts
  for each row execute function public.forum_posts_after_insert();

create trigger forum_posts_after_delete
  after delete on public.forum_posts
  for each row execute function public.forum_posts_after_delete();

-- ---------------------------------------------------------------------------
-- Views (security_invoker; every exposed column is already public)
-- ---------------------------------------------------------------------------
create view public.forum_category_feed
with (security_invoker = true)
as
select
  c.slug,
  c.name,
  c.description,
  c.sort_order,
  s.thread_count,
  s.last_post_at
from public.forum_categories c
cross join lateral (
  select count(*)::integer as thread_count, max(t.last_post_at) as last_post_at
  from public.forum_threads t
  where t.category_slug = c.slug
) s;
comment on view public.forum_category_feed is 'ForumCategory (src/lib/types.ts). Order by sort_order.';

create view public.forum_thread_feed
with (security_invoker = true)
as
select
  t.id,
  t.category_slug,
  c.name as category_name,
  t.user_id,
  p.username::text as username,
  p.avatar_path as author_avatar_path,
  t.title,
  t.body,
  t.created_at,
  t.last_post_at,
  t.reply_count,
  (case when t.created_at > now() - interval '48 hours' then 1 else 0 end
   + rc.recent_replies)::integer as recent_post_count,
  coalesce(lp.username, p.username)::text as last_poster_username
from public.forum_threads t
join public.forum_categories c on c.slug = t.category_slug
join public.profiles p on p.id = t.user_id
cross join lateral (
  select count(*)::integer as recent_replies
  from public.forum_posts fp
  where fp.thread_id = t.id
    and fp.created_at > now() - interval '48 hours'
) rc
left join lateral (
  select lpp.username
  from public.forum_posts fp
  join public.profiles lpp on lpp.id = fp.user_id
  where fp.thread_id = t.id
  order by fp.created_at desc, fp.id desc
  limit 1
) lp on true;
comment on view public.forum_thread_feed is
  'ForumThread (src/lib/types.ts): thread + category name + author + posts in last 48 h + newest poster.';

create view public.forum_post_feed
with (security_invoker = true)
as
select
  fp.id,
  fp.thread_id,
  fp.user_id,
  p.username::text as username,
  p.avatar_path as author_avatar_path,
  fp.body,
  fp.created_at
from public.forum_posts fp
join public.profiles p on p.id = fp.user_id;
comment on view public.forum_post_feed is 'ForumPost (src/lib/types.ts): replies with author. Order by created_at asc.';

revoke all on table public.forum_category_feed, public.forum_thread_feed, public.forum_post_feed
  from public, anon, authenticated;
grant select on table public.forum_category_feed, public.forum_thread_feed, public.forum_post_feed
  to anon, authenticated;
grant all on table public.forum_category_feed, public.forum_thread_feed, public.forum_post_feed
  to service_role;

-- ---------------------------------------------------------------------------
-- RPC: hot threads
-- ---------------------------------------------------------------------------
-- Threads with >= 3 posts (opening post + replies) in the last p_hours, ordered by
--   (posts_in_window + 2 * distinct_posters_in_window) / (hours_since_last_post + 2) ^ 1.5
-- p_hours is clamped to 1..720, p_limit to 1..50. Empty when nothing qualifies.
create function public.forum_hot_threads(p_hours integer default 48, p_limit integer default 5)
returns setof public.forum_thread_feed
language sql
stable
security definer
set search_path = ''
as $$
  with params as (
    select now() - make_interval(hours => least(greatest(coalesce(p_hours, 48), 1), 720)) as since,
           least(greatest(coalesce(p_limit, 5), 1), 50) as lim
  ),
  window_posts as (
    -- A thread created in the window has last_post_at >= created_at >= since,
    -- so the last_post_at predicate lets forum_threads_last_post_idx do the work.
    select t.id as thread_id, t.user_id, t.created_at
    from public.forum_threads t, params
    where t.last_post_at > params.since
      and t.created_at > params.since
    union all
    select fp.thread_id, fp.user_id, fp.created_at
    from public.forum_posts fp, params
    where fp.created_at > params.since
  ),
  scored as (
    select
      wp.thread_id,
      (count(*) + 2 * count(distinct wp.user_id))::double precision
        / power(extract(epoch from (now() - max(wp.created_at)))::double precision / 3600 + 2, 1.5::double precision)
        as hot
    from window_posts wp
    group by wp.thread_id
    having count(*) >= 3
  )
  select f.*
  from scored s
  join public.forum_thread_feed f on f.id = s.thread_id
  order by s.hot desc, f.last_post_at desc, f.id
  limit (select lim from params);
$$;
comment on function public.forum_hot_threads(integer, integer) is
  'Hot forum threads (forum_thread_feed rows): >= 3 posts in the window, scored by activity + distinct posters, decayed by age of the newest post.';

revoke all on function public.forum_hot_threads(integer, integer) from public, anon, authenticated;
grant execute on function public.forum_hot_threads(integer, integer) to anon, authenticated, service_role;
