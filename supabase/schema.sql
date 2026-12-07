-- Encrypted sync for Prépa foot. Paste this whole file in Supabase > SQL Editor > Run.
-- One row per user. `data` is encrypted on the device (AES-256-GCM): the server
-- cannot read it. Row Level Security: a signed-in user sees and changes only their row.

create table if not exists public.vaults (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  salt       text   not null,          -- random, for the key derivation (not secret)
  iv         text   not null,          -- random, new at each upload (not secret)
  data       text   not null,          -- the encrypted app data
  iterations integer not null,         -- PBKDF2 rounds used for the key
  updated_at bigint not null           -- last change, in ms (decides which device wins)
);

alter table public.vaults enable row level security;
alter table public.vaults force row level security;

drop policy if exists "read own vault" on public.vaults;
drop policy if exists "add own vault" on public.vaults;
drop policy if exists "change own vault" on public.vaults;
drop policy if exists "delete own vault" on public.vaults;

create policy "read own vault" on public.vaults
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own vault" on public.vaults
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own vault" on public.vaults
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own vault" on public.vaults
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Visitors who are not signed in get nothing at all.
revoke all on public.vaults from anon;
grant select, insert, update, delete on public.vaults to authenticated;
