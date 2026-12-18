-- A durable record of sign-in and claim attempts, kept in the app's own database because Workers
-- Logs last 7 days and Supabase Auth's audit log doesn't say what it keeps on the Free plan.
--
-- `email` is what the visitor typed, or the verified account's; a failed email-link sign-in has
-- none, since the link carries only a token. Deleting a sign-in account keeps its events, with
-- `user_id` set to null, so the record of attempts survives.

create table public.auth_events (
  id uuid primary key default gen_random_uuid(),
  -- `claim_link` is a visit to /claim, the link in outreach to archived members.
  kind text not null check (kind in ('link_requested', 'sign_in', 'claim', 'claim_link')),
  -- How a sign-in was verified: an emailed link, a 6-digit code, Google, or a PKCE code exchange
  -- whose provider is unknown because it failed.
  method text check (method in ('email_link', 'email_code', 'google', 'pkce')),
  outcome text not null check (outcome in ('succeeded', 'failed')),
  email text check (email is null or email = lower(email)),
  user_id uuid references auth.users (id) on delete set null,
  -- Why it failed: Supabase Auth's error code, or the app's own reason.
  detail text,
  created_at timestamptz not null default now(),
  constraint auth_events_method_only_for_sign_in check ((kind = 'sign_in') = (method is not null))
);

create index auth_events_created_at_idx on public.auth_events (created_at desc);
create index auth_events_email_idx on public.auth_events (email, created_at desc) where email is not null;

alter table public.auth_events enable row level security;
