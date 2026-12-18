-- Members no longer accept an ethos agreement at sign-up or in onboarding, and no code reads or
-- writes these columns any more.

alter table public.profiles drop column agreements_accepted_at;
alter table public.application_drafts drop column agreements_accepted_at;
