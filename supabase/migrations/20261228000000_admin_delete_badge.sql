-- Admins can remove a badge from a profile (Remove button on each badge, AAL2 like the other
-- admin deletes). Audited in admin_actions as delete_badge / badge.
--
-- admin_actions.target_id is a uuid, so badges get a uuid handle (uid) for the API and the log.

alter table public.badges add column uid uuid not null default gen_random_uuid();
alter table public.badges add constraint badges_uid_key unique (uid);

alter table public.admin_actions drop constraint admin_actions_action_check;
alter table public.admin_actions add constraint admin_actions_action_check check (action in (
  'delete_weld', 'delete_comment', 'delete_forum_thread', 'delete_forum_post',
  'ban_user', 'unban_user', 'delete_badge'));
alter table public.admin_actions drop constraint admin_actions_target_type_check;
alter table public.admin_actions add constraint admin_actions_target_type_check check (target_type in (
  'weld', 'comment', 'forum_thread', 'forum_post', 'user', 'badge'));

create function public.admin_delete_badge(p_badge uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.admin_guard();
  v_reason text := public.admin_clean_reason(p_reason);
  v_badge public.badges%rowtype;
begin
  delete from public.badges b
  where b.uid = p_badge
  returning b.* into v_badge;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  insert into public.admin_actions (admin_id, action, target_type, target_id, target_user_id, reason, details)
  values (v_admin, 'delete_badge', 'badge', p_badge, v_badge.user_id, v_reason,
          jsonb_build_object('kind', v_badge.kind, 'place', v_badge.place, 'week_number', v_badge.week_number,
                             'week_ending', v_badge.week_ending, 'score', v_badge.score, 'weld_title', v_badge.weld_title));
end;
$$;
comment on function public.admin_delete_badge(uuid, text) is 'Admin (AAL2): remove a badge from a profile, audited.';

revoke all on function public.admin_delete_badge(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_delete_badge(uuid, text) to authenticated;
