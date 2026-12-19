-- Weekly rankings.
--
-- Every Saturday at 23:59 America/New_York the week ends:
--   1. each user's weekly score (sum of their rounded weld scores, = public.user_score()) is
--      recorded in weekly_results and ADDED to profiles.cumulative_score (subtracted when
--      negative). cumulative_score persists forever;
--   2. every weld is deleted. FKs cascade to votes, comments and comment_votes. The weld
--      images are queued in storage_purge_queue; /api/cron/purge-storage (Vercel cron) deletes
--      them from the `welds` bucket with the service role (SQL cannot remove storage objects);
--   3. weekly_reset_state.ends_at moves to the next Saturday 23:59 New York time.
-- pg_cron runs public.run_weekly_reset() every minute; it does nothing until ends_at has
-- passed, so the reset happens within a minute of the deadline and DST needs no special case.
--
-- Displayed scores: the score shown next to a handle everywhere (public_profiles.user_score,
-- weld_feed.author_score / top_comment_author_score, comment_feed.author_score,
-- forum_thread_feed.author_score / last_poster_score, forum_post_feed.author_score) is now the
-- CUMULATIVE score. Column names and types are unchanged (views returned by RPCs keep their
-- shape). The live weekly score is exposed as public_profiles.weekly_score and as
-- user_leaderboard.user_score (the weekly leaderboard ranks by it), and via public.user_score().
--
-- Upload gate: get_vote_progress counted vote ROWS, which the reset deletes (cascade), and with
-- no welds nobody could vote again: everyone would be locked out of uploading for good. It now
-- uses profiles.vote_count (maintained by cast_vote / claim_anonymous_votes, never reset) plus
-- unclaimed anonymous votes from the IP hash, which is the same number as before for any
-- existing data. Accounts that already exist are unlocked outright (profiles.upload_unlocked).

-- ---------------------------------------------------------------------------
-- Cumulative score
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column cumulative_score bigint not null default 0;
comment on column public.profiles.cumulative_score is
  'Sum of the user''s weekly scores from every finished week (may be negative). Written only by run_weekly_reset.';
grant select (cumulative_score) on public.profiles to anon, authenticated;

-- ---------------------------------------------------------------------------
-- State + history + storage queue
-- ---------------------------------------------------------------------------
create function public.next_week_end(p_after timestamptz)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_local timestamp := p_after at time zone 'America/New_York';
  v_end timestamp;
begin
  -- Saturday = dow 6.
  v_end := date_trunc('day', v_local)
         + make_interval(days => ((6 - extract(dow from v_local)::int + 7) % 7))
         + interval '23 hours 59 minutes';
  if v_end <= v_local then
    v_end := v_end + interval '7 days';
  end if;
  return v_end at time zone 'America/New_York';
end;
$$;
comment on function public.next_week_end(timestamptz) is
  'First Saturday 23:59 America/New_York strictly after p_after.';

create table public.weekly_reset_state (
  id boolean primary key default true check (id),
  ends_at timestamptz not null,
  last_reset_at timestamptz
);
comment on table public.weekly_reset_state is
  'Single row: when the current week ends (countdown target). Maintained by run_weekly_reset.';
insert into public.weekly_reset_state (ends_at) values (public.next_week_end(now()));

alter table public.weekly_reset_state enable row level security;
create policy "reset state is public" on public.weekly_reset_state for select to anon, authenticated using (true);
revoke all on public.weekly_reset_state from public, anon, authenticated;
grant select on public.weekly_reset_state to anon, authenticated;

create table public.weekly_results (
  week_ending timestamptz not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  weekly_score bigint not null,
  weld_count integer not null,
  primary key (week_ending, user_id)
);
comment on table public.weekly_results is 'Each user''s weekly score at every reset. service_role only.';
alter table public.weekly_results enable row level security;
revoke all on public.weekly_results from public, anon, authenticated;

create table public.storage_purge_queue (
  bucket text not null,
  path text not null,
  queued_at timestamptz not null default now(),
  primary key (bucket, path)
);
comment on table public.storage_purge_queue is
  'Storage objects of deleted welds, removed by /api/cron/purge-storage. service_role only.';
alter table public.storage_purge_queue enable row level security;
revoke all on public.storage_purge_queue from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The reset
-- ---------------------------------------------------------------------------
create function public.run_weekly_reset()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_end timestamptz;
begin
  select s.ends_at into v_end from public.weekly_reset_state s where s.id for update;
  if v_end is null or now() < v_end then
    return false;
  end if;

  insert into public.weekly_results (week_ending, user_id, weekly_score, weld_count)
  select v_end, w.user_id, sum(round(w.score))::bigint, count(*)::int
  from public.welds w
  group by w.user_id;

  update public.profiles p
  set cumulative_score = p.cumulative_score + r.weekly_score
  from public.weekly_results r
  where r.week_ending = v_end and r.user_id = p.id;

  insert into public.storage_purge_queue (bucket, path)
  select 'welds', w.image_path from public.welds w
  on conflict do nothing;

  delete from public.welds where true; -- cascades: votes, comments, comment_votes

  update public.weekly_reset_state
  set ends_at = public.next_week_end(now()), last_reset_at = now()
  where id;

  return true;
end;
$$;
comment on function public.run_weekly_reset() is
  'Ends the week if weekly_reset_state.ends_at has passed (see migration header). Returns true if it reset. Run by pg_cron every minute.';
revoke all on function public.run_weekly_reset() from public, anon, authenticated;
grant execute on function public.run_weekly_reset() to service_role;

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
select cron.schedule('weldrank-weekly-reset', '* * * * *', 'select public.run_weekly_reset()');

-- ---------------------------------------------------------------------------
-- Upload gate survives resets
-- ---------------------------------------------------------------------------
-- Grandfathering: every account that exists when this migration runs may upload without
-- the 10-vote onboarding. Accounts created later start false and go through the gate once
-- (their vote_count persists, so they stay unlocked after resets). Read by getVoteProgress
-- with the service role; not client-readable.
alter table public.profiles
  add column upload_unlocked boolean not null default false;
comment on column public.profiles.upload_unlocked is
  'Skips the 10-vote upload gate (accounts that existed before weekly rankings). Service role only.';
update public.profiles set upload_unlocked = true where true;

-- ---------------------------------------------------------------------------
create or replace function public.get_vote_progress(p_ip_hash text, p_voter uuid default null)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    -- Grandfathered accounts report at least the gate (10 = VOTES_REQUIRED_TO_UPLOAD in
    -- src/lib/types.ts) so the arena bar from cast_vote stays full for them.
    when coalesce((select p.upload_unlocked from public.profiles p where p.id = p_voter), false)
      then greatest(10, x.n)
    else x.n
  end
  from (
    select (
      coalesce((select p.vote_count from public.profiles p where p.id = p_voter), 0)
      + (select count(*) from public.votes v where v.voter_id is null and v.ip_hash = p_ip_hash)
    )::integer as n
  ) x;
$$;
comment on function public.get_vote_progress(text, uuid) is
  'Votes counting toward the 10-vote upload gate: profiles.vote_count of p_voter (persists across weekly resets) plus unclaimed anonymous votes from p_ip_hash. service_role only.';

-- ---------------------------------------------------------------------------
-- Views: displayed score = cumulative (same columns, same order; one appended column)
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
  public.is_banned(p.id) as is_banned,
  p.cumulative_score as user_score,
  (select coalesce(sum(round(ws.score)), 0)::bigint
   from public.welds ws where ws.user_id = p.id) as weekly_score
from public.profiles p;

create or replace view public.weld_feed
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
  tc.username as top_comment_username,
  w.source_credit,
  w.source_url,
  w.source_license,
  p.avatar_path as author_avatar_path,
  p.cumulative_score as author_score,
  tc.cumulative_score as top_comment_author_score
from public.welds w
join public.profiles p on p.id = w.user_id
cross join lateral (
  select count(*)::integer as comment_count
  from public.comments c
  where c.weld_id = w.id
) cc
left join lateral (
  select c.body, c.score, cp.username, c.user_id, cp.cumulative_score
  from public.comments c
  join public.profiles cp on cp.id = c.user_id
  where c.weld_id = w.id
  order by c.score desc, c.created_at desc
  limit 1
) tc on true;

create or replace view public.comment_feed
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
  w.title as weld_title,
  p.avatar_path as author_avatar_path,
  p.cumulative_score as author_score
from public.comments c
join public.profiles p on p.id = c.user_id
join public.welds w on w.id = c.weld_id;

create or replace view public.forum_thread_feed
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
  coalesce(lp.username, p.username)::text as last_poster_username,
  p.cumulative_score as author_score,
  coalesce(lp.cumulative_score, p.cumulative_score) as last_poster_score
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
  select lpp.username, fp.user_id, lpp.cumulative_score
  from public.forum_posts fp
  join public.profiles lpp on lpp.id = fp.user_id
  where fp.thread_id = t.id
  order by fp.created_at desc, fp.id desc
  limit 1
) lp on true;

create or replace view public.forum_post_feed
with (security_invoker = true)
as
select
  fp.id,
  fp.thread_id,
  fp.user_id,
  p.username::text as username,
  p.avatar_path as author_avatar_path,
  fp.body,
  fp.created_at,
  p.cumulative_score as author_score
from public.forum_posts fp
join public.profiles p on p.id = fp.user_id;

-- Weekly leaderboard: still ranked by this week's score (user_score); cumulative appended.
create or replace view public.user_leaderboard
with (security_invoker = true)
as
select
  p.id,
  p.username,
  p.avatar_path,
  sum(round(w.score))::bigint as user_score,
  count(w.id)::int as weld_count,
  max(round(w.score))::bigint as best_score,
  rank() over (order by sum(round(w.score)) desc)::int as rank,
  p.user_score as cumulative_score
from public.public_profiles p
join public.welds w on w.user_id = p.id
where not p.is_banned
group by p.id, p.username, p.avatar_path, p.user_score;

comment on view public.public_profiles is
  'Profile (src/lib/types.ts). Excludes location_ip_hash/lat/lon, avatar_updated_at and ban details (only is_banned). user_score = cumulative score (finished weeks); weekly_score = this week''s sum of weld scores.';
comment on view public.weld_feed is
  'WeldWithMeta (src/lib/types.ts): weld + author (username, avatar, cumulative score) + comment count + top comment (highest score, ties newest) with its author''s cumulative score.';
comment on view public.forum_thread_feed is
  'ForumThread (src/lib/types.ts): thread + category name + author + posts in last 48 h + newest poster, with author/last-poster cumulative scores.';
comment on view public.user_leaderboard is
  'Weekly leaderboard: users with ≥1 weld this week ranked by user_score (this week''s sum of weld scores). rank: 1 = highest; ties share a rank. cumulative_score = finished weeks.';
