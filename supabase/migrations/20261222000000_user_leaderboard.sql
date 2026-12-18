-- User leaderboard: every non-banned user with at least one weld, ranked by
-- user_score (sum of their rounded weld scores, same as public.user_score()).
-- Built on public_profiles + welds, so it exposes nothing those don't already.
create view public.user_leaderboard
with (security_invoker = true)
as
select
  p.id,
  p.username,
  p.avatar_path,
  sum(round(w.score))::bigint as user_score,
  count(w.id)::int as weld_count,
  max(round(w.score))::bigint as best_score,
  rank() over (order by sum(round(w.score)) desc)::int as rank
from public.public_profiles p
join public.welds w on w.user_id = p.id
where not p.is_banned
group by p.id, p.username, p.avatar_path;

comment on view public.user_leaderboard is
  'Users with ≥1 weld ranked by user_score (sum of weld scores). rank: 1 = highest; ties share a rank.';

revoke all on public.user_leaderboard from public, anon, authenticated;
grant select on public.user_leaderboard to anon, authenticated, service_role;
