import type { Db } from "~/lib/db.server";

export type RsvpResult = { ok: true; going: boolean } | { ok: false; status: number; error: string };

/**
 * Sets the member's RSVP on or off (CAL-4). Setting the same state twice changes nothing, so a
 * double click or a retried post is harmless. Only a scheduled event that hasn't ended takes RSVPs.
 */
export async function setRsvp(sql: Db, eventId: string, profileId: string, going: boolean): Promise<RsvpResult> {
  const [event] = await sql<{ open: boolean }[]>`
    select (status = 'scheduled' and starts_at + make_interval(mins => duration_minutes) > now()) as open
    from public.events where id = ${eventId}
  `;
  if (!event) return { ok: false, status: 404, error: "That event wasn't found." };
  if (going) {
    if (!event.open) return { ok: false, status: 409, error: "This event is no longer taking RSVPs." };
    await sql`
      insert into public.event_rsvps (event_id, profile_id) values (${eventId}, ${profileId})
      on conflict (event_id, profile_id) do nothing
    `;
  } else {
    await sql`delete from public.event_rsvps where event_id = ${eventId} and profile_id = ${profileId}`;
  }
  return { ok: true, going };
}
