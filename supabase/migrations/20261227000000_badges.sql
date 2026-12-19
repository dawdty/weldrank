-- Weekly badges.
--
-- When the week ends, run_weekly_reset() now awards, before it clears the board:
--   * top_welder: the 3 highest weekly scores (weekly_results). Shown as shining badges.
--   * best_weld:  the 3 highest-scoring welds of the week. Shown as matte medals, labelled
--                 "Best Weld (Week N)"; the weld itself is deleted by the reset, so its title and
--                 score are kept on the badge.
-- Places use rank(), so ties share a place (two #1s, then #3). Banned users get none.
-- week_number counts finished weeks: the week ending 2026-12-19 is Week 1.
-- Badges are public (profiles show them) and written only by run_weekly_reset.

create table public.badges (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('top_welder', 'best_weld')),
  place smallint not null check (place between 1 and 3),
  week_number integer not null check (week_number >= 1),
  week_ending timestamptz not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  score bigint not null,
  weld_id uuid,
  weld_title text,
  awarded_at timestamptz not null default now(),
  constraint badges_one_per_weld unique nulls not distinct (kind, week_ending, user_id, weld_id)
);
comment on table public.badges is
  'Weekly awards: top_welder (top 3 weekly scores) and best_weld (top 3 welds). Written by run_weekly_reset.';
create index badges_user_idx on public.badges (user_id, week_ending desc);

alter table public.badges enable row level security;
create policy "badges are public" on public.badges for select to anon, authenticated using (true);
revoke all on public.badges from public, anon, authenticated;
grant select on public.badges to anon, authenticated;
grant all on public.badges to service_role;

create or replace function public.run_weekly_reset()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_end timestamptz;
  v_week integer;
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

  -- Badges, before the welds go. Week number = finished weeks so far + 1. rank() lets ties share
  -- a place. Banned users are skipped.
  v_week := (select count(distinct r.week_ending) from public.weekly_results r where r.week_ending < v_end) + 1;

  insert into public.badges (kind, place, week_number, week_ending, user_id, score)
  select 'top_welder', x.place, v_week, v_end, x.user_id, x.weekly_score
  from (
    select r.user_id, r.weekly_score, rank() over (order by r.weekly_score desc)::smallint as place
    from public.weekly_results r
    where r.week_ending = v_end and not public.is_banned(r.user_id)
  ) x
  where x.place <= 3
  on conflict do nothing;

  insert into public.badges (kind, place, week_number, week_ending, user_id, score, weld_id, weld_title)
  select 'best_weld', x.place, v_week, v_end, x.user_id, x.score, x.id, x.title
  from (
    select w.id, w.user_id, w.title, round(w.score)::bigint as score,
           rank() over (order by w.score desc)::smallint as place
    from public.welds w
    where not public.is_banned(w.user_id)
  ) x
  where x.place <= 3
  on conflict do nothing;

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
