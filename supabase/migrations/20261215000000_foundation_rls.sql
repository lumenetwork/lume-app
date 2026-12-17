-- Foundation RLS automation and media metadata table.
-- Server code reaches Postgres through Hyperdrive as a role that bypasses RLS, and enforces
-- permissions in application code. Every table in `public` enables RLS with zero policies so
-- Supabase's Data API roles (`anon`, `authenticated`) can read nothing.

create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  cmd record;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name is not null and cmd.schema_name in ('public') and cmd.schema_name not in ('pg_catalog', 'information_schema') and cmd.schema_name not like 'pg_toast%' and cmd.schema_name not like 'pg_temp%' then
      begin
        execute format('alter table if exists %s enable row level security', cmd.object_identity);
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %: %', cmd.object_identity, sqlerrm;
      end;
    end if;
  end loop;
end;
$$;

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
    create event trigger ensure_rls
      on ddl_command_end
      when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      execute function public.rls_auto_enable();
  end if;
end
$$;

-- Uploaded objects stored in the `MEDIA` R2 bucket and served through `/media/<key>`.
create table public.media_objects (
  id uuid primary key default gen_random_uuid(),
  r2_key text not null unique,
  -- References public.profiles, added once that table exists (20261215020000).
  uploader_id uuid,
  scope text not null check (scope in ('public', 'members', 'circle', 'admin')),
  scope_ref_id uuid,
  filename text not null,
  mime_type text not null,
  byte_size integer not null check (byte_size > 0),
  created_at timestamptz not null default now(),
  constraint media_objects_r2_key_format check (r2_key ~ '^[0-9a-f-]{36}\.[a-z0-9]{2,5}$'),
  constraint media_objects_circle_ref check ((scope = 'circle') = (scope_ref_id is not null))
);

create index media_objects_uploader_id_idx on public.media_objects (uploader_id);
create index media_objects_scope_ref_idx on public.media_objects (scope, scope_ref_id);

alter table public.media_objects enable row level security;
