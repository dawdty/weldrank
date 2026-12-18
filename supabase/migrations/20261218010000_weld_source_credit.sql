-- Photo credit for welds sourced from openly licensed collections (CC BY / BY-SA
-- require attribution). Null for welds users photographed themselves.
alter table public.welds
  add column source_credit text check (char_length(source_credit) <= 300),
  add column source_url text check (source_url ~ '^https://' and char_length(source_url) <= 500),
  add column source_license text check (char_length(source_license) <= 40);

-- New columns appended at the end so get_matchup (returns setof weld_feed) keeps working.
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
  w.source_license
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
