-- Zero-based weld scores + per-user Weldrank score.
--
-- 1. Weld scores start at 0 instead of 1000. Elo (K = 32) only depends on score
--    DIFFERENCES, so shifting every existing weld by -1000 changes no outcome, no expected
--    value and no ranking; it only moves the origin. Scores can now be negative. Nothing in
--    the schema assumed positivity: there is no check constraint on welds.score,
--    welds_score_idx (score desc) orders negatives correctly in both directions, cast_vote
--    adds/subtracts a delta, and get_matchup uses abs(score difference).
--    Because every vote is zero-sum and every weld starts at 0, the sum of all weld scores
--    stays 0 (up to float rounding).
--
-- 2. A user's Weldrank score = sum of their welds' scores (each rounded to a whole point,
--    so it equals the sum of the numbers the UI shows), 0 with no welds. Exposed as:
--      * public.user_score(uuid) RPC (anon + authenticated + service_role);
--      * public_profiles.user_score;
--      * weld_feed.author_score + weld_feed.top_comment_author_score;
--      * comment_feed.author_score;
--      * forum_thread_feed.author_score + forum_thread_feed.last_poster_score
--        (forum_hot_threads returns setof forum_thread_feed, so it picks these up too);
--      * forum_post_feed.author_score.
--    Computed on read with a correlated sum over welds (welds_user_id_idx on
--    (user_id, created_at desc) from the init migration serves the lookup), so it is always
--    current and needs no triggers.
--
-- Views are recreated with `create or replace view`, APPENDING columns only (existing column
-- names, types and order unchanged: get_matchup returns setof weld_feed and
-- forum_hot_threads returns setof forum_thread_feed). `create or replace` keeps the views'
-- existing grants (select to anon/authenticated, all to service_role) and comments.
-- Everything exposed is already public (welds are anon-readable), so the views stay
-- security_invoker.

-- ---------------------------------------------------------------------------
-- 1. Zero-based weld scores
-- ---------------------------------------------------------------------------
alter table public.welds alter column score set default 0;

update public.welds set score = score - 1000;

comment on column public.welds.score is
  'Elo rating (K = 32). New welds start at 0; may be negative. Maintained by cast_vote.';

-- ---------------------------------------------------------------------------
-- 2. user_score(uuid)
-- ---------------------------------------------------------------------------
create function public.user_score(p_user uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(round(w.score)), 0)::bigint
  from public.welds w
  where w.user_id = p_user;
$$;
comment on function public.user_score(uuid) is
  'Weldrank score of a user: sum of their welds'' scores (each rounded), 0 if none. May be negative.';

revoke all on function public.user_score(uuid) from public, anon, authenticated;
grant execute on function public.user_score(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Views (append-only column changes)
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
  (select coalesce(sum(round(ws.score)), 0)::bigint
   from public.welds ws where ws.user_id = p.id) as user_score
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
  (select coalesce(sum(round(ws.score)), 0)::bigint
   from public.welds ws where ws.user_id = w.user_id) as author_score,
  case when tc.user_id is not null then
    (select coalesce(sum(round(ws.score)), 0)::bigint
     from public.welds ws where ws.user_id = tc.user_id)
  end as top_comment_author_score
from public.welds w
join public.profiles p on p.id = w.user_id
cross join lateral (
  select count(*)::integer as comment_count
  from public.comments c
  where c.weld_id = w.id
) cc
left join lateral (
  select c.body, c.score, cp.username, c.user_id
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
  (select coalesce(sum(round(ws.score)), 0)::bigint
   from public.welds ws where ws.user_id = c.user_id) as author_score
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
  (select coalesce(sum(round(ws.score)), 0)::bigint
   from public.welds ws where ws.user_id = t.user_id) as author_score,
  (select coalesce(sum(round(ws.score)), 0)::bigint
   from public.welds ws where ws.user_id = coalesce(lp.user_id, t.user_id)) as last_poster_score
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
  select lpp.username, fp.user_id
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
  (select coalesce(sum(round(ws.score)), 0)::bigint
   from public.welds ws where ws.user_id = fp.user_id) as author_score
from public.forum_posts fp
join public.profiles p on p.id = fp.user_id;

comment on view public.public_profiles is
  'Profile (src/lib/types.ts). Excludes location_ip_hash/lat/lon, avatar_updated_at and ban details (only is_banned). user_score = sum of the user''s weld scores.';
comment on view public.weld_feed is
  'WeldWithMeta (src/lib/types.ts): weld + author (username, avatar, Weldrank score) + comment count + top comment (highest score, ties newest) with its author''s score.';
comment on view public.forum_thread_feed is
  'ForumThread (src/lib/types.ts): thread + category name + author + posts in last 48 h + newest poster, with author/last-poster Weldrank scores.';
