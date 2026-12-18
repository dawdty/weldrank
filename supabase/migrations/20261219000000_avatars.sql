-- Profile pictures (CONTRACT.md "Round 2" → "Avatars").
--
-- * profiles.avatar_path: path inside the public `avatars` bucket, `{user_id}/{uuid}.webp`.
--   Written only by POST/DELETE /api/profile/avatar with the service role (after sharp
--   re-encoding + moderation), so users get SELECT on it but no UPDATE.
-- * profiles.avatar_updated_at: server-side rate-limit marker (1 change per 30 s). The route
--   claims the slot with a conditional UPDATE (`... where avatar_updated_at is null or
--   avatar_updated_at <= <now - 30s>`), which is atomic under row locking. Not exposed to clients.
-- * Views are recreated with `create or replace view`, APPENDING the new column at the end
--   (get_matchup returns setof weld_feed, so existing column order must never change).
--   Existing grants on the views are preserved by `create or replace`.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column avatar_path text
    constraint profiles_avatar_path_format
    check (avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'),
  add column avatar_updated_at timestamptz;

comment on column public.profiles.avatar_path is
  'Path in the public `avatars` bucket ({user_id}/{uuid}.webp). Service-role writes only.';
comment on column public.profiles.avatar_updated_at is
  'Last avatar change/attempt; rate limit for /api/profile/avatar. Not client-readable.';

-- Public read (security_invoker views need the column grant). No update grant:
-- `grant update (username)` from the init migration stays the only user-writable column.
grant select (avatar_path) on public.profiles to anon, authenticated;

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
  p.avatar_path
from public.profiles p;
comment on view public.public_profiles is 'Profile (src/lib/types.ts). Excludes location_ip_hash/lat/lon and avatar_updated_at.';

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
  p.avatar_path as author_avatar_path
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
  p.avatar_path as author_avatar_path
from public.comments c
join public.profiles p on p.id = c.user_id
join public.welds w on w.id = c.weld_id;

-- ---------------------------------------------------------------------------
-- Storage: public `avatars` bucket. Objects are `{user_id}/{uuid}.webp`, always a
-- 250×250 WebP produced by the server. Writes are service-role only (bypasses RLS),
-- so there are deliberately no insert/update/delete policies for users.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 200000, array['image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "avatars are public" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'avatars');
