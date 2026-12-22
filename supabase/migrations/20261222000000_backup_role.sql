-- The user nightly backups read the database as (docs/strategy-backups.md). It can read every table,
-- past row-level security, and change nothing.
--
-- It has no password here, so nobody can sign in as it until one is set by hand
-- (docs/config-backups.md). Roles belong to the whole server and survive `supabase db reset`,
-- hence the check.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'lume_backup') then
    create role lume_backup login bypassrls;
  end if;
end
$$;

grant pg_read_all_data to lume_backup;
alter role lume_backup set default_transaction_read_only = on;
