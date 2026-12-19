-- Duplicate-image guard for weld uploads.
--
-- POST /api/welds computes a 256-bit perceptual difference hash (dHash, src/lib/image-hash.ts)
-- of the re-encoded image and claims it with claim_weld_image_hash() BEFORE classifying and
-- storing. A claim fails when any stored hash is within p_max_distance bits (Hamming), so
-- re-saved / resized / recompressed copies of the same photo are caught, not only identical
-- bytes. Claims are serialised with a transaction advisory lock, so two concurrent uploads of
-- the same image cannot both pass.
--
-- Lifetime: hashes OUTLIVE their weld. The weekly reset and admin deletions leave the hash in
-- place (weld_id becomes null), so a photo can never be posted again. Only the owner deleting
-- their own weld frees its hash (BEFORE DELETE trigger, auth.uid() = owner).
--
-- service_role only (no client access).

create table public.weld_image_hashes (
  id bigint generated always as identity primary key,
  weld_id uuid unique references public.welds (id) on delete set null,
  user_id uuid references public.profiles (id) on delete set null,
  dhash bit(256) not null,
  created_at timestamptz not null default now()
);
comment on table public.weld_image_hashes is
  'Perceptual hash of every uploaded weld image; blocks re-uploads (see migration header). service_role only.';

alter table public.weld_image_hashes enable row level security;
revoke all on public.weld_image_hashes from public, anon, authenticated;
grant all on public.weld_image_hashes to service_role;

-- Returns the new claim id, or null when the image is a duplicate (nothing inserted).
create function public.claim_weld_image_hash(p_user uuid, p_hash text, p_max_distance integer default 20)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bit(256) := p_hash::bit(256);
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('weld_image_hashes'));
  if exists (
    select 1 from public.weld_image_hashes h
    where bit_count(h.dhash # v_hash) <= p_max_distance
  ) then
    return null;
  end if;
  insert into public.weld_image_hashes (user_id, dhash) values (p_user, v_hash)
  returning id into v_id;
  return v_id;
end;
$$;
comment on function public.claim_weld_image_hash(uuid, text, integer) is
  'Claims a 256-bit dHash (string of 256 0/1) for an upload; null if a stored hash is within p_max_distance bits. service_role only.';
revoke all on function public.claim_weld_image_hash(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.claim_weld_image_hash(uuid, text, integer) to service_role;

-- Owner deleting their own weld frees the image. Runs BEFORE DELETE, i.e. before the FK's
-- "set null" action, so the row can still be found by weld_id.
create function public.welds_release_image_hash()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.uid() = old.user_id then
    delete from public.weld_image_hashes where weld_id = old.id;
  end if;
  return old;
end;
$$;
revoke all on function public.welds_release_image_hash() from public, anon, authenticated;

create trigger welds_release_image_hash
  before delete on public.welds
  for each row execute function public.welds_release_image_hash();
