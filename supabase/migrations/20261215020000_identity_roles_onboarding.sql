-- Identity, legacy user_archive, sociocratic roles, invites, onboarding, and membership terms.
--
-- Deleting a member's sign-in account deletes their profile and what's only theirs (preferences,
-- roles, membership terms). Records other people share or rely on, such as invites they sent and
-- the role audit log, keep their rows with the reference set to null.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (email = lower(email)),
  first_name text not null default '',
  last_name text not null default '',
  display_name text not null default '',
  avatar_r2_key text references public.media_objects (r2_key) on delete set null,
  short_bio text,
  introduction text,
  location text,
  country_code text,
  time_zone text,
  status text not null default 'pending' check (status in ('pending', 'active', 'deactivated')),
  activation_source text check (activation_source in ('archive_claim', 'member_invite', 'admin_approved')),
  agreements_accepted_at timestamptz,
  profile_completed_at timestamptz,
  introduction_completed_at timestamptz,
  onboarding_completed_at timestamptz,
  deactivated_at timestamptz,
  deactivated_by uuid references public.profiles (id) on delete set null,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_email_idx on public.profiles (email);
create index profiles_status_idx on public.profiles (status);

alter table public.profiles enable row level security;

alter table public.media_objects
  add constraint media_objects_uploader_id_fkey
  foreign key (uploader_id) references public.profiles (id) on delete set null;

create table public.user_archive (
  id uuid primary key default gen_random_uuid(),
  legacy_source text not null default 'lume_sql',
  legacy_id text not null,
  email text check (email is null or email = lower(email)),
  first_name text,
  last_name text,
  display_name text not null,
  avatar_r2_key text references public.media_objects (r2_key) on delete set null,
  legacy_avatar_url text,
  bio text,
  location text,
  country_code text,
  legacy_joined_at timestamptz,
  legacy_expires_at timestamptz,
  claimed_by_user_id uuid unique references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index user_archive_legacy_source_id_idx on public.user_archive (legacy_source, legacy_id);
create unique index user_archive_email_unique_idx on public.user_archive (email) where email is not null;
create index user_archive_claimed_by_idx on public.user_archive (claimed_by_user_id);

alter table public.user_archive enable row level security;

create table public.member_preferences (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  show_in_directory boolean not null default true,
  allow_direct_messages boolean not null default true,
  show_activity boolean not null default true,
  email_choices text[] not null default array['direct_message', 'mention', 'desire_promoted', 'decision_review', 'circle_update', 'newsletter']::text[],
  updated_at timestamptz not null default now()
);

alter table public.member_preferences enable row level security;

create table public.roles (
  key text primary key,
  name text not null unique,
  built_in boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.roles (key, name, built_in)
values
  ('admin', 'Admin', true),
  ('circle_lead', 'Circle Lead', true),
  ('tech_steward', 'Tech Steward', true)
on conflict (key) do nothing;

alter table public.roles enable row level security;

create table public.user_roles (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role_key text not null references public.roles (key) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (profile_id, role_key)
);

create index user_roles_role_key_idx on public.user_roles (role_key);

alter table public.user_roles enable row level security;

create table public.role_audit_log (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  role_key text not null,
  role_name text not null,
  action text not null check (action in ('granted', 'removed')),
  actor_id uuid references public.profiles (id) on delete set null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  constraint role_audit_reason_required_on_remove check (action <> 'removed' or length(trim(reason)) > 0)
);

create index role_audit_log_profile_idx on public.role_audit_log (profile_id, created_at desc);

alter table public.role_audit_log enable row level security;

-- Holds cold /sign-up applications until the visitor confirms email ownership via Magic Link or OTP.
create table public.application_drafts (
  email text primary key check (email = lower(email)),
  first_name text not null,
  last_name text not null,
  location text not null,
  country_code text not null,
  introduction text not null,
  referral_note text,
  agreements_accepted_at timestamptz not null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

create index application_drafts_expires_at_idx on public.application_drafts (expires_at);

alter table public.application_drafts enable row level security;

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles (id) on delete cascade,
  introduction text not null,
  location text not null,
  country_code text not null,
  referral_note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);

create index applications_status_created_idx on public.applications (status, created_at asc);

alter table public.applications enable row level security;

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  -- Null once the inviter's account is deleted; their unredeemed invites stop working.
  created_by uuid references public.profiles (id) on delete set null,
  note text not null default '',
  inviter_strength integer check (inviter_strength is null or (inviter_strength between 1 and 4)),
  expires_at timestamptz not null,
  redeemed_by uuid unique references public.profiles (id) on delete set null,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index invites_created_by_idx on public.invites (created_by, created_at desc);

alter table public.invites enable row level security;

create table public.invite_hints (
  invite_id uuid not null references public.invites (id) on delete cascade,
  suggested_profile_id uuid not null references public.profiles (id) on delete cascade,
  primary key (invite_id, suggested_profile_id)
);

create index invite_hints_suggested_profile_idx on public.invite_hints (suggested_profile_id);

alter table public.invite_hints enable row level security;

create table public.membership_periods (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  tier text,
  kind text not null check (kind in ('complimentary_relaunch', 'scholarship', 'annual_contribution')),
  external_payment_ref text,
  created_at timestamptz not null default now(),
  constraint membership_periods_dates_in_order check (ends_at >= starts_at)
);

create index membership_periods_profile_ends_idx on public.membership_periods (profile_id, ends_at desc);

alter table public.membership_periods enable row level security;
