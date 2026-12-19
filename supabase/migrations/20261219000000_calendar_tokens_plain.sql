-- Members' ICS feed tokens are stored as they are, so the calendar can show a member's feed links
-- whenever they look. A token unlocks only a read-only list of events without meeting links, which
-- anyone able to read this table could read from public.events anyway, so a hash protected nothing.
-- Existing tokens were stored only as hashes and can't be shown, so they're dropped: their feeds
-- stop working and each member gets a new token when they next open the calendar.
delete from public.member_calendar_tokens;

alter table public.member_calendar_tokens
  drop column token_hash,
  add column token text not null unique;
