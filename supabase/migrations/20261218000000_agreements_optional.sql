-- Sign-up and onboarding no longer ask members to accept an ethos agreement, so the app stops
-- writing `agreements_accepted_at`. Code from before this change still writes it to drafts, so
-- the column stays for now, without its not-null rule; a later migration drops both copies once
-- no live code uses them (docs/strategy-deployment.md).

alter table public.application_drafts alter column agreements_accepted_at drop not null;
