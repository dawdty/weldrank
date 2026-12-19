-- New forum threads: 1 per 30 s per user (was 60 s). Same function as in
-- 20261219010000_forum.sql with only the interval changed. Weld upload and avatar cooldowns
-- (10 s) live in the API routes, not the database.
create or replace function public.forum_threads_before_insert()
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
    where t.last_at <= now() - interval '30 seconds'
  returning 1 into v_ok;
  if v_ok is null then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  return new;
end;
$$;
comment on function public.forum_threads_before_insert() is
  'Normalises title/body, sets reply_count=0 and last_post_at=created_at, rate-limits 1 thread / 30 s per user.';
