-- Which sign-in accounts have been deleted, so that restoring a backup from before a deletion can
-- delete them again (docs/strategy-backups.md, Privacy). It holds only an ID that no longer matches
-- anything outside the backups.
--
-- Backups last 90 days, so older entries have no use and are cleared as new ones arrive.

create table public.deleted_accounts (
  user_id uuid primary key,
  deleted_at timestamptz not null default now()
);

alter table public.deleted_accounts enable row level security;

-- Runs as its owner because Supabase Auth, which deletes accounts, can't write to `public`.
create function public.record_deleted_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.deleted_accounts where deleted_at < now() - interval '100 days';
  insert into public.deleted_accounts (user_id) values (old.id) on conflict (user_id) do nothing;
  return null;
end;
$$;

revoke execute on function public.record_deleted_account() from public, anon, authenticated;

create trigger record_deleted_account
  after delete on auth.users
  for each row execute function public.record_deleted_account();
