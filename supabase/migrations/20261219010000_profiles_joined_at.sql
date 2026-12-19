-- When a member first joined Lume, on their profile. A returning member's date comes from the
-- archive record they claimed, the earlier date winning if they joined again since; it stays null
-- when the archive doesn't know it, since they joined at some unknown point before the relaunch.
-- Anyone else joins when they become a member: an invite redeemed or an application approved.
alter table public.profiles add column joined_at timestamptz;

update public.profiles p
set joined_at = a.legacy_joined_at
from public.user_archive a
where a.claimed_by_user_id = p.id
  and a.legacy_joined_at is not null;

-- Members who joined without an archive record: an approved application's review, else the
-- profile's creation, which is when an invite was redeemed.
update public.profiles p
set joined_at = coalesce(
  (select ap.reviewed_at from public.applications ap where ap.profile_id = p.id and ap.status = 'approved'),
  p.created_at
)
where p.joined_at is null
  and p.activation_source in ('member_invite', 'admin_approved')
  and not exists (select 1 from public.user_archive a where a.claimed_by_user_id = p.id);
