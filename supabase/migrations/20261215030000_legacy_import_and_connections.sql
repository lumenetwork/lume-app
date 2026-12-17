-- Legacy Lume SQL archive tables (forum categories, threads, posts, events, resources),
-- SumApp relationship edges (`connections`), and legacy survey attributes.
-- All tables enable RLS with zero policies; application code accesses Postgres via Hyperdrive.

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  source_profile_id uuid references public.profiles (id) on delete cascade,
  source_archive_id uuid references public.user_archive (id) on delete cascade,
  target_profile_id uuid references public.profiles (id) on delete cascade,
  target_archive_id uuid references public.user_archive (id) on delete cascade,
  strength smallint not null check (strength between 1 and 4),
  reason text not null default '',
  origin text not null default 'member' check (origin in ('member', 'sumapp', 'invite')),
  legacy_source text,
  legacy_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connections_source_one_endpoint check (num_nonnulls(source_profile_id, source_archive_id) = 1),
  constraint connections_target_one_endpoint check (num_nonnulls(target_profile_id, target_archive_id) = 1),
  constraint connections_no_self_loop check (
    (source_profile_id is null or source_profile_id is distinct from target_profile_id)
    and (source_archive_id is null or source_archive_id is distinct from target_archive_id)
  )
);

create unique index connections_legacy_source_id_idx
  on public.connections (legacy_source, legacy_id)
  where legacy_source is not null and legacy_id is not null;

create unique index connections_endpoints_unique_idx
  on public.connections (
    coalesce(source_profile_id, source_archive_id),
    (source_profile_id is not null),
    coalesce(target_profile_id, target_archive_id),
    (target_profile_id is not null)
  );

create index connections_source_profile_idx
  on public.connections (source_profile_id)
  where source_profile_id is not null;

create index connections_source_archive_idx
  on public.connections (source_archive_id)
  where source_archive_id is not null;

create index connections_target_profile_idx
  on public.connections (target_profile_id)
  where target_profile_id is not null;

create index connections_target_archive_idx
  on public.connections (target_archive_id)
  where target_archive_id is not null;

alter table public.connections enable row level security;

create table public.legacy_forum_categories (
  id uuid primary key default gen_random_uuid(),
  legacy_source text not null default 'lume_sql',
  legacy_id text not null,
  slug text not null,
  name text not null,
  description text not null default '',
  is_introductions boolean not null default false,
  sort_order integer not null default 0,
  legacy_created_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index legacy_forum_categories_source_id_idx
  on public.legacy_forum_categories (legacy_source, legacy_id);

create index legacy_forum_categories_slug_idx
  on public.legacy_forum_categories (slug);

alter table public.legacy_forum_categories enable row level security;

create table public.legacy_forum_threads (
  id uuid primary key default gen_random_uuid(),
  legacy_source text not null default 'lume_sql',
  legacy_id text not null,
  category_id uuid references public.legacy_forum_categories (id) on delete set null,
  title text not null,
  slug text not null,
  author_archive_id uuid references public.user_archive (id) on delete set null,
  author_profile_id uuid references public.profiles (id) on delete set null,
  is_pinned boolean not null default false,
  is_locked boolean not null default false,
  -- Null when the legacy record has no date.
  legacy_created_at timestamptz,
  legacy_updated_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index legacy_forum_threads_source_id_idx
  on public.legacy_forum_threads (legacy_source, legacy_id);

create index legacy_forum_threads_category_created_idx
  on public.legacy_forum_threads (category_id, legacy_created_at desc);

create index legacy_forum_threads_author_archive_idx
  on public.legacy_forum_threads (author_archive_id);

create index legacy_forum_threads_author_profile_idx
  on public.legacy_forum_threads (author_profile_id);

alter table public.legacy_forum_threads enable row level security;

create table public.legacy_forum_posts (
  id uuid primary key default gen_random_uuid(),
  legacy_source text not null default 'lume_sql',
  legacy_id text not null,
  thread_id uuid not null references public.legacy_forum_threads (id) on delete cascade,
  parent_post_id uuid references public.legacy_forum_posts (id) on delete set null,
  author_archive_id uuid references public.user_archive (id) on delete set null,
  author_profile_id uuid references public.profiles (id) on delete set null,
  body_markdown text not null,
  raw_html text,
  -- Null when the legacy record has no date.
  legacy_created_at timestamptz,
  legacy_updated_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index legacy_forum_posts_source_id_idx
  on public.legacy_forum_posts (legacy_source, legacy_id);

create index legacy_forum_posts_thread_created_idx
  on public.legacy_forum_posts (thread_id, legacy_created_at asc);

create index legacy_forum_posts_parent_post_idx
  on public.legacy_forum_posts (parent_post_id);

create index legacy_forum_posts_author_archive_idx
  on public.legacy_forum_posts (author_archive_id);

create index legacy_forum_posts_author_profile_idx
  on public.legacy_forum_posts (author_profile_id);

alter table public.legacy_forum_posts enable row level security;

create table public.legacy_events (
  id uuid primary key default gen_random_uuid(),
  legacy_source text not null default 'lume_sql',
  legacy_id text not null,
  title text not null,
  summary text not null default '',
  description text not null default '',
  location text,
  external_url text,
  recording_url text,
  host_archive_id uuid references public.user_archive (id) on delete set null,
  host_profile_id uuid references public.profiles (id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  time_zone text not null default 'UTC',
  visibility text not null default 'members' check (visibility in ('public', 'members')),
  created_at timestamptz not null default now(),
  constraint legacy_events_dates_in_order check (ends_at is null or ends_at >= starts_at)
);

create unique index legacy_events_source_id_idx
  on public.legacy_events (legacy_source, legacy_id);

create index legacy_events_starts_at_idx
  on public.legacy_events (starts_at desc);

create index legacy_events_host_archive_idx
  on public.legacy_events (host_archive_id);

create index legacy_events_host_profile_idx
  on public.legacy_events (host_profile_id);

alter table public.legacy_events enable row level security;

create table public.legacy_resources (
  id uuid primary key default gen_random_uuid(),
  legacy_source text not null default 'lume_sql',
  legacy_id text not null,
  title text not null,
  summary text not null default '',
  body_markdown text not null default '',
  kind text not null default 'link' check (kind in ('link', 'document', 'video', 'audio', 'newsletter')),
  external_url text,
  r2_key text,
  tags text[] not null default '{}'::text[],
  author_archive_id uuid references public.user_archive (id) on delete set null,
  author_profile_id uuid references public.profiles (id) on delete set null,
  legacy_published_at timestamptz,
  visibility text not null default 'members' check (visibility in ('public', 'members')),
  created_at timestamptz not null default now()
);

create unique index legacy_resources_source_id_idx
  on public.legacy_resources (legacy_source, legacy_id);

create index legacy_resources_kind_published_idx
  on public.legacy_resources (kind, legacy_published_at desc);

create index legacy_resources_author_archive_idx
  on public.legacy_resources (author_archive_id);

create index legacy_resources_author_profile_idx
  on public.legacy_resources (author_profile_id);

alter table public.legacy_resources enable row level security;

create table public.legacy_survey_attributes (
  id uuid primary key default gen_random_uuid(),
  archive_id uuid not null references public.user_archive (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete set null,
  legacy_source text not null check (legacy_source in ('lume_sql', 'sumapp')),
  question_key text not null,
  question_label text not null,
  answer_values text[] not null default '{}'::text[],
  raw_text text,
  updated_at timestamptz not null default now()
);

create unique index legacy_survey_attributes_archive_source_key_idx
  on public.legacy_survey_attributes (archive_id, legacy_source, question_key);

create index legacy_survey_attributes_profile_idx
  on public.legacy_survey_attributes (profile_id);

alter table public.legacy_survey_attributes enable row level security;
