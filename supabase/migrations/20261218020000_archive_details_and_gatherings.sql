-- Membership details from the old WordPress site for `user_archive`, and the old site's Gathering
-- registrations from 2015 to 2025.

-- `legacy_expires_at` is the old site's membership expiry, null for memberships that never expired.
-- `membership_rate` is a member's own rate where the old site set one; the rest paid its default.
alter table public.user_archive
  add column nickname text,
  add column organization text,
  add column website text,
  add column membership_type text,
  add column membership_rate numeric(10, 2),
  add column membership_referrer_id uuid references public.user_archive (id) on delete set null,
  add column last_access_at timestamptz;

-- One row per person per Gathering, from the best of their registrations: refunded ones aren't
-- imported. `archive_id` is null for registrants who weren't members. A registration isn't proof
-- of attendance: `payment_status` keeps what the old site recorded (Paid, Processing or null).
create table public.archived_gathering_registrations (
  id uuid primary key default gen_random_uuid(),
  legacy_source text not null default 'lume_sql',
  legacy_entry_id text not null,
  gathering_year integer not null check (gathering_year between 2000 and 2100),
  gathering text not null,
  archive_id uuid references public.user_archive (id) on delete set null,
  first_name text,
  last_name text,
  ticket text,
  payment_status text,
  registered_at timestamptz not null,
  created_at timestamptz not null default now()
);

create unique index archived_gathering_registrations_legacy_idx
  on public.archived_gathering_registrations (legacy_source, legacy_entry_id);
create unique index archived_gathering_registrations_member_year_idx
  on public.archived_gathering_registrations (archive_id, gathering_year)
  where archive_id is not null;
create index archived_gathering_registrations_year_idx
  on public.archived_gathering_registrations (gathering_year);

alter table public.archived_gathering_registrations enable row level security;
