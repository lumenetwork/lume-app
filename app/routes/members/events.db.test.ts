import { expect, test } from "vitest";

import type { Db } from "~/lib/db.server";
import { getEventRecord } from "~/lib/events.server";
import { setRsvp } from "~/lib/rsvps.server";
import { addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { createTestContext, postTo } from "~/lib/test-services";
import { action as eventAction } from "./event-detail";
import { action as editAction, loader as editLoader } from "./event-edit";

const form = {
  title: "Salon",
  description: "",
  category: "salon",
  date: "2030-03-17",
  time: "12:00",
  timezone: "America/Toronto",
  durationMinutes: "60",
  locationKind: "online",
  meetingUrl: "https://zoom.us/j/secret",
};

describeDb("hosting an event, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  /** A member's session on the event pages, with the email their actions send. */
  async function session(sql: Db, name: string) {
    const viewerId = await addMember(sql, `${name}@example.org`, { firstName: name, lastName: "" });
    const { context, sent } = createTestContext({ viewerId, sql });
    return {
      viewerId,
      sent,
      edit: (fields: Record<string, string>, eventId?: string) =>
        postTo(editAction, fields, { context, params: eventId ? { eventId } : {} }),
      open: (eventId?: string) =>
        editLoader({ context, params: eventId ? { eventId } : {}, request: new Request("https://lumenetwork.org/") } as never),
      act: (eventId: string, fields: Record<string, string>) => postTo(eventAction, fields, { context, params: { eventId } }),
    };
  }

  const create = async (host: Awaited<ReturnType<typeof session>>, fields = {}) => {
    const { location } = await host.edit({ ...form, ...fields });
    return location!.replace("/events/", "");
  };

  test("a host creates an event, and everyone going hears when it moves or is cancelled, once each", async () => {
    await inRolledBackTransaction(async (sql) => {
      const host = await session(sql, "hana");
      const guest = await session(sql, "gia");
      const eventId = await create(host);

      expect(await guest.act(eventId, { intent: "rsvp", going: "1" })).toEqual({ status: 200, data: { status: "You're going." } });
      await guest.act(eventId, { intent: "rsvp", going: "1" });
      expect(guest.sent.map((m) => [m.to, m.tag])).toEqual([["gia@example.org", "rsvp-confirmation"]]);

      // A new title alone isn't worth an email; a new time is.
      await host.edit({ ...form, title: "Renamed" }, eventId);
      expect(host.sent).toEqual([]);
      await host.edit({ ...form, title: "Renamed", time: "15:00" }, eventId);
      expect(host.sent).toMatchObject([{ to: "gia@example.org", subject: "New time: Renamed", stream: "outbound" }]);
      expect(host.sent[0]!.textBody).toContain("3:00");
      expect(host.sent[0]!.attachments![0]!.content).toContain("METHOD:REQUEST");

      await host.act(eventId, { intent: "cancel" });
      await host.act(eventId, { intent: "cancel" });
      expect(host.sent.slice(1)).toMatchObject([{ to: "gia@example.org", subject: "Cancelled: Renamed" }]);
      expect(host.sent[1]!.attachments![0]!.content).toContain("METHOD:CANCEL");
      expect(JSON.stringify([host.sent, guest.sent])).not.toContain("secret");
    });
  });

  test("the form offers a host's own time zone under the name it's saved by", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { viewerId, edit, open } = await session(sql, "kavi");
      await sql`update public.profiles set time_zone = 'Asia/Kolkata' where id = ${viewerId}`;
      const blank = await open();
      expect(blank.fields.timezone).toBe("Asia/Kolkata");
      expect(blank.timeZones).toContain("Asia/Kolkata");

      // A profile can hold another valid name for a zone.
      await sql`update public.profiles set time_zone = 'US/Eastern' where id = ${viewerId}`;
      expect((await open()).timeZones).toContain("US/Eastern");

      // Events saved under a zone's old name keep their zone when they're edited.
      const { location } = await edit({ ...form, timezone: "Asia/Calcutta" });
      const saved = await open(location!.replace("/events/", ""));
      expect(saved.timeZones).toContain(saved.fields.timezone);
      expect(saved.fields).toMatchObject({ timezone: "Asia/Kolkata", time: form.time });
    });
  });

  test("only its hosts and Admins can change an event", async () => {
    await inRolledBackTransaction(async (sql) => {
      const host = await session(sql, "hana");
      const other = await session(sql, "omar");
      const eventId = await create(host);

      expect(await other.edit({ ...form, title: "Mine now" }, eventId)).toMatchObject({ status: 403 });
      expect(await other.act(eventId, { intent: "cancel" })).toMatchObject({ status: 403 });
      expect(await getEventRecord(sql, eventId)).toMatchObject({ title: "Salon", status: "scheduled" });
      expect(await other.edit(form, "not-an-id")).toMatchObject({ status: 404 });
      expect(await other.act(eventId, { intent: "wave" })).toMatchObject({ status: 400 });
    });
  });

  test("a change isn't emailed to someone who has backed out, left, or whose address stopped taking email", async () => {
    await inRolledBackTransaction(async (sql) => {
      const host = await session(sql, "hana");
      const eventId = await create(host);
      for (const name of ["gia", "backed-out", "left", "bounced"]) {
        await (await session(sql, name)).act(eventId, { intent: "rsvp", going: "1" });
      }
      const [backedOut] = await sql<{ id: string }[]>`select id from public.profiles where email = 'backed-out@example.org'`;
      expect(await setRsvp(sql, eventId, backedOut!.id, false)).toMatchObject({ going: false, changed: true });
      await sql`update public.profiles set status = 'deactivated' where email = 'left@example.org'`;
      await sql`
        insert into public.email_suppressions (email, stream, reason, origin)
        values ('bounced@example.org', 'outbound', 'HardBounce', 'Recipient')
      `;

      await host.act(eventId, { intent: "cancel" });
      expect(host.sent.map((m) => m.to)).toEqual(["gia@example.org"]);
    });
  });

  test("a co-host can cancel, and no one can edit an event once it's cancelled", async () => {
    await inRolledBackTransaction(async (sql) => {
      const host = await session(sql, "hana");
      const cohost = await session(sql, "cole");
      const eventId = await create(host);
      await sql`insert into public.event_cohosts (event_id, profile_id) values (${eventId}, ${cohost.viewerId})`;

      expect(await cohost.act(eventId, { intent: "cancel" })).toMatchObject({ status: 200 });
      expect(await host.edit({ ...form, title: "Back on" }, eventId)).toEqual({ status: 302, location: `/events/${eventId}` });
      expect(await getEventRecord(sql, eventId)).toMatchObject({ title: "Salon", status: "cancelled" });
    });
  });

  test("an event that grows out of a desire tells whoever posted or +1'd it", async () => {
    await inRolledBackTransaction(async (sql) => {
      const host = await session(sql, "hana");
      const author = await session(sql, "avi");
      const fan = await session(sql, "fay");
      const [desire] = await sql<{ id: string }[]>`
        insert into public.desires (author_id, title) values (${author.viewerId}, 'More poetry') returning id
      `;
      await sql`insert into public.desire_votes (desire_id, profile_id) values (${desire!.id}, ${fan.viewerId}), (${desire!.id}, ${host.viewerId})`;

      const eventId = await create(host, { originDesireIds: desire!.id });
      expect(host.sent.map((m) => m.to).sort()).toEqual(["avi@example.org", "fay@example.org"]);
      expect(host.sent[0]!.textBody).toContain('+1\'d: "More poetry"');
      expect(host.sent[0]!.textBody).toContain(`/events/${eventId}`);
    });
  });

  test("cancelling an event opens the desires it grew out of again, unless another event grew out of them too", async () => {
    await inRolledBackTransaction(async (sql) => {
      const host = await session(sql, "hana");
      const [poetry, walks] = await sql<{ id: string }[]>`
        insert into public.desires (author_id, title) values (${host.viewerId}, 'More poetry'), (${host.viewerId}, 'More walks') returning id
      `;
      const first = await create(host, { originDesireIds: `${poetry!.id},${walks!.id}` });
      const second = await create(host, { originDesireIds: walks!.id });
      const third = await create(host, { originDesireIds: walks!.id });
      const desires = () => sql`select status, promoted_event_id as event from public.desires where author_id = ${host.viewerId} order by title`;

      await host.act(first, { intent: "cancel" });
      expect(await desires()).toEqual([{ status: "open", event: null }, { status: "scheduled", event: third }]);
      await host.act(third, { intent: "cancel" });
      expect(await desires()).toEqual([{ status: "open", event: null }, { status: "scheduled", event: second }]);
      await host.act(second, { intent: "cancel" });
      expect(await desires()).toEqual([{ status: "open", event: null }, { status: "open", event: null }]);
    });
  });
});
