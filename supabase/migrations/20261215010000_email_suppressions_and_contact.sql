-- Postmark stream suppressions and public Contact form submissions.

create table public.email_suppressions (
  email text not null check (email = lower(email)),
  -- The IDs of the Postmark server's streams (app/lib/email-choices.ts).
  stream text not null check (stream in ('outbound', 'notifications-stream', 'broadcast')),
  reason text not null,
  origin text,
  suppressed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (email, stream)
);

create index email_suppressions_stream_at_idx on public.email_suppressions (stream, suppressed_at desc);

alter table public.email_suppressions enable row level security;

create table public.contact_submissions (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  email text not null check (email = lower(email)),
  phone text,
  message text not null,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

create index contact_submissions_created_at_idx on public.contact_submissions (created_at desc);

alter table public.contact_submissions enable row level security;
