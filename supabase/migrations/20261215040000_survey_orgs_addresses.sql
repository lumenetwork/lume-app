-- Profiles extension, private compliance street addresses, organizations,
-- schema-driven Adult-Development Survey, and initial survey question seeds.
-- All public tables enable RLS with zero policies; application code accesses Postgres via Hyperdrive.

alter table public.profiles
  add column if not exists show_email boolean not null default false,
  add column if not exists contact_links jsonb not null default '[]'::jsonb
    check (jsonb_typeof(contact_links) = 'array');

-- Physically separated from `public.profiles` so directory/profile loaders never touch street addresses.
create table public.private_member_addresses (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  address_line1 text not null default '',
  address_line2 text not null default '',
  city text not null default '',
  state_region text not null default '',
  postal_code text not null default '',
  country_code text not null default 'US',
  updated_at timestamptz not null default now()
);

alter table public.private_member_addresses enable row level security;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  website_url text,
  logo_r2_key text references public.media_objects (r2_key) on delete set null,
  description text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index organizations_lower_name_idx on public.organizations (lower(name));
create index organizations_created_by_idx on public.organizations (created_by);

alter table public.organizations enable row level security;

create table public.profile_organizations (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  role_title text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (profile_id, organization_id)
);

create index profile_organizations_org_idx on public.profile_organizations (organization_id);

alter table public.profile_organizations enable row level security;

create table public.survey_questions (
  id uuid primary key default gen_random_uuid(),
  question_key text not null unique,
  kind text not null check (kind in ('single_select', 'multi_select', 'short_text', 'long_text')),
  label text not null,
  help_text text not null default '',
  placeholder text not null default '',
  allow_other boolean not null default false,
  required boolean not null default false,
  hidden boolean not null default false,
  is_built_in boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index survey_questions_visible_sort_idx on public.survey_questions (hidden, sort_order);

alter table public.survey_questions enable row level security;

create table public.survey_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.survey_questions (id) on delete cascade,
  label text not null,
  sort_order integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index survey_options_question_lower_label_idx
  on public.survey_options (question_id, lower(label));
create index survey_options_question_visible_sort_idx
  on public.survey_options (question_id, hidden, sort_order);

alter table public.survey_options enable row level security;

create table public.profile_answers (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.survey_questions (id) on delete cascade,
  selected_values text[] not null default '{}'::text[],
  text_value text not null default '',
  other_text text not null default '',
  updated_at timestamptz not null default now(),
  primary key (profile_id, question_id)
);

create index profile_answers_question_idx on public.profile_answers (question_id);
create index profile_answers_selected_values_gin_idx on public.profile_answers using gin (selected_values);

alter table public.profile_answers enable row level security;

-- Seed the 5 initial Adult-Development survey questions and options.
insert into public.survey_questions (
  question_key, kind, label, help_text, placeholder, allow_other, required, is_built_in, sort_order
)
values
  (
    'practices_modalities',
    'multi_select',
    'Practices & Modalities',
    'Which adult-development practices or modalities are part of your work?',
    '',
    true,
    false,
    true,
    10
  ),
  (
    'theoretical_lineages',
    'multi_select',
    'Theoretical Lineages & Lenses',
    'Which developmental frameworks or lineages inform your inquiry?',
    '',
    true,
    false,
    true,
    20
  ),
  (
    'growing_edge',
    'long_text',
    'Current Growing Edge / Inquiry',
    'What question or practice is most alive for you right now?',
    'Share what is at your growing edge...',
    false,
    false,
    true,
    30
  ),
  (
    'skills_offerings',
    'multi_select',
    'Skills & Offerings',
    'Ways you enjoy contributing or holding space with peers.',
    '',
    true,
    false,
    true,
    40
  ),
  (
    'areas_to_collaborate',
    'multi_select',
    'Areas to Collaborate / Seeking',
    'Where would you welcome collaborators or shared inquiry?',
    '',
    true,
    false,
    true,
    50
  )
on conflict (question_key) do nothing;

insert into public.survey_options (question_id, label, sort_order)
select q.id, v.label, v.sort_order
from public.survey_questions q
join (
  values
    ('practices_modalities', 'Developmental coaching', 10),
    ('practices_modalities', 'Executive & leadership development', 20),
    ('practices_modalities', 'Group facilitation', 30),
    ('practices_modalities', 'Somatic & embodied practice', 40),
    ('practices_modalities', 'Organizational transformation', 50),
    ('practices_modalities', 'Research & academia', 60),
    ('practices_modalities', 'Developmental assessment & scoring', 70),
    ('theoretical_lineages', 'Constructive-Developmental / Kegan', 10),
    ('theoretical_lineages', 'Ego Development / Loevinger / Cook-Greuter / STAGES', 20),
    ('theoretical_lineages', 'Action Inquiry / Torbert', 30),
    ('theoretical_lineages', 'Lectica / Fischer', 40),
    ('theoretical_lineages', 'Integral', 50),
    ('theoretical_lineages', 'Adult Learning', 60),
    ('theoretical_lineages', 'Complexity / Cynefin', 70),
    ('theoretical_lineages', 'Sociocracy', 80),
    ('skills_offerings', '1:1 coaching & mentoring', 10),
    ('skills_offerings', 'Salon & workshop hosting', 20),
    ('skills_offerings', 'Curriculum & program design', 30),
    ('skills_offerings', 'Qualitative & developmental research', 40),
    ('skills_offerings', 'Writing & editorial', 50),
    ('skills_offerings', 'Community weaving', 60),
    ('skills_offerings', 'Governance & sociocratic facilitation', 70),
    ('areas_to_collaborate', 'Research collaboration', 10),
    ('areas_to_collaborate', 'Co-writing & publishing', 20),
    ('areas_to_collaborate', 'Practice & inquiry pods', 30),
    ('areas_to_collaborate', 'Local or regional chapter', 40),
    ('areas_to_collaborate', 'Peer supervision', 50),
    ('areas_to_collaborate', 'Co-hosting a Lume Salon', 60)
) as v(question_key, label, sort_order)
  on v.question_key = q.question_key
on conflict (question_id, lower(label)) do nothing;
