-- Update for several accounts. Run once in Supabase > SQL Editor (after schema.sql).

-- Each account's encrypted copy stays small: refuse anything over 3 MB.
alter table public.vaults drop constraint if exists vaults_data_size;
alter table public.vaults add constraint vaults_data_size check (length(data) < 3000000);

-- Lets a signed-in player delete their own account (and, by cascade, their online copy).
-- "security definer": runs with the rights needed to delete from auth.users,
-- but only ever deletes the row of the person who calls it (auth.uid()).
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
