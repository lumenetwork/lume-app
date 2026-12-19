-- RSVP confirmation emails are a new email choice, on by default: every member gets it, including
-- those who saved their email choices before it existed, and new members get it from the default.
alter table public.member_preferences
  alter column email_choices set default
    array['rsvp_confirmation', 'direct_message', 'mention', 'desire_promoted', 'decision_review', 'circle_update', 'newsletter']::text[];

update public.member_preferences
set email_choices = array_prepend('rsvp_confirmation', email_choices)
where not ('rsvp_confirmation' = any(email_choices));
