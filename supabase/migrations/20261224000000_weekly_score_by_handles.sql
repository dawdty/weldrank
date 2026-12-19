-- Weekly score next to handles.
--
-- The score shown after a username everywhere (orange pill) is now THIS WEEK's score again:
-- weld_feed.author_score / top_comment_author_score, comment_feed.author_score,
-- forum_thread_feed.author_score / last_poster_score and forum_post_feed.author_score go back
-- to the sum of the user's current (rounded) weld scores, exactly as defined in
-- 20261221000000_zero_scores.sql (same columns, same order). They read 0 right after a reset.
-- public_profiles is unchanged: user_score = cumulative, weekly_score = this week.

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

comment on view public.weld_feed is
  'WeldWithMeta (src/lib/types.ts): weld + author (username, avatar, weekly score) + comment count + top comment (highest score, ties newest) with its author''s weekly score.';
comment on view public.forum_thread_feed is
  'ForumThread (src/lib/types.ts): thread + category name + author + posts in last 48 h + newest poster, with author/last-poster weekly scores.';
