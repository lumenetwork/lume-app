-- Spatial Desire Wall (M6): sticky-note wishes on a shared canvas, +1 votes, links between
-- notes, and comments. `scope_ref_id` and `promoted_circle_id` point at Circles and forum topics,
-- whose tables arrive later (M9, M10); they gain foreign keys then. `promoted_event_id` gains its
-- foreign key in the events migration that follows this one.

create table public.desires (
  id uuid primary key default gen_random_uuid(),
  scope text not null default 'global' check (scope in ('global', 'circle', 'topic')),
  scope_ref_id uuid,
  -- Null once the author's account is deleted, so other members' votes, comments and links stay.
  author_id uuid references public.profiles (id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 120),
  body text not null default '' check (length(body) <= 4000),
  category text not null default 'general'
    check (category in ('general', 'learning', 'practice', 'gathering', 'collaboration', 'support')),
  color text not null default 'yellow' check (color in ('yellow', 'pink', 'blue', 'green', 'purple', 'orange')),
  pos_x double precision not null default 0 check (pos_x between 0 and 3200),
  pos_y double precision not null default 0 check (pos_y between 0 and 2000),
  status text not null default 'open' check (status in ('open', 'scheduled', 'circle_formed', 'archived')),
  promoted_event_id uuid,
  promoted_circle_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint desires_scope_ref check ((scope = 'global') = (scope_ref_id is null))
);

create index desires_scope_status_idx on public.desires (scope, scope_ref_id, status);
create index desires_author_idx on public.desires (author_id, created_at desc);
create index desires_promoted_event_idx on public.desires (promoted_event_id) where promoted_event_id is not null;

alter table public.desires enable row level security;

create table public.desire_votes (
  desire_id uuid not null references public.desires (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (desire_id, profile_id)
);

create index desire_votes_profile_idx on public.desire_votes (profile_id);

alter table public.desire_votes enable row level security;

create table public.desire_links (
  id uuid primary key default gen_random_uuid(),
  from_desire_id uuid not null references public.desires (id) on delete cascade,
  to_desire_id uuid not null references public.desires (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint desire_links_no_self_loop check (from_desire_id <> to_desire_id)
);

-- One link per pair of notes, whichever way it was drawn.
create unique index desire_links_pair_idx
  on public.desire_links (least(from_desire_id, to_desire_id), greatest(from_desire_id, to_desire_id));
create index desire_links_from_idx on public.desire_links (from_desire_id);
create index desire_links_to_idx on public.desire_links (to_desire_id);

alter table public.desire_links enable row level security;

create table public.desire_comments (
  id uuid primary key default gen_random_uuid(),
  desire_id uuid not null references public.desires (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index desire_comments_desire_idx on public.desire_comments (desire_id, created_at);
create index desire_comments_author_idx on public.desire_comments (author_id);

alter table public.desire_comments enable row level security;
