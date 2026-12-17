-- Calendar, Salons and events (M7): member-hosted events stored as UTC instants with the host's
-- IANA zone, cohosts, RSVPs, and hashed tokens for live ICS feeds. `circle_id` gains a foreign key
-- when Circles arrive (M9).

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 160),
  description text not null default '' check (length(description) <= 8000),
  category text not null default 'salon'
    check (category in ('salon', 'workshop', 'circle_meeting', 'governance', 'social', 'other')),
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 5 and 1440),
  time_zone text not null,
  location_kind text not null default 'online' check (location_kind in ('online', 'in_person', 'hybrid')),
  -- Shown only to the hosts, Admins and members who RSVP (app/lib/events.ts → canSeeMeetingUrl).
  meeting_url text,
  venue_text text,
  is_external_crosspost boolean not null default false,
  external_url text,
  circle_id uuid,
  -- Null once the host's account is deleted, so the event and its RSVPs stay; Admins and cohosts
  -- can still edit it.
  host_id uuid references public.profiles (id) on delete set null,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  origin_desire_ids uuid[] not null default '{}',
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index events_starts_at_idx on public.events (starts_at);
create index events_status_starts_at_idx on public.events (status, starts_at);
create index events_host_idx on public.events (host_id);
create index events_circle_idx on public.events (circle_id) where circle_id is not null;
create index events_origin_desires_idx on public.events using gin (origin_desire_ids);

alter table public.events enable row level security;

create table public.event_cohosts (
  event_id uuid not null references public.events (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, profile_id)
);

create index event_cohosts_profile_idx on public.event_cohosts (profile_id);

alter table public.event_cohosts enable row level security;

create table public.event_rsvps (
  event_id uuid not null references public.events (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, profile_id)
);

create index event_rsvps_profile_idx on public.event_rsvps (profile_id);

alter table public.event_rsvps enable row level security;

-- One live ICS feed token per member, stored only as its SHA-256 hash.
create table public.member_calendar_tokens (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now()
);

alter table public.member_calendar_tokens enable row level security;

alter table public.desires
  add constraint desires_promoted_event_fk
  foreign key (promoted_event_id) references public.events (id) on delete set null;
