import { expect, test } from "vitest";

import { getOrCreateCalendarToken } from "~/lib/events.server";
import { addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { createTestContext, outcomeOf } from "~/lib/test-services";
import { loader as feedLoader } from "./calendar-ics";
import { loader as fileLoader } from "./members/event-ics";

describeDb("calendar feeds and files, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("a feed's token is all it needs, and each feed has what it should but never a meeting link", async () => {
    await inRolledBackTransaction(async (sql) => {
      const me = await addMember(sql, "feeds-me@example.org");
      const other = await addMember(sql, "feeds-other@example.org");
      const add = async (hostId: string, title: string) => {
        const [event] = await sql<{ id: string }[]>`
          insert into public.events (title, starts_at, duration_minutes, time_zone, host_id, meeting_url)
          values (${title}, now() + interval '1 day', 60, 'UTC', ${hostId}, 'https://zoom.us/j/secret') returning id
        `;
        return event!.id;
      };
      const mine = await add(me, "Mine");
      await add(other, "Theirs");
      const token = await getOrCreateCalendarToken(sql, me);
      const { context } = createTestContext({ sql });
      const open = async (path: string, params: Record<string, string> = {}) => {
        const response = await feedLoader({ context, params, request: new Request(`https://lumenetwork.org${path}`) } as never);
        return { status: response.status, body: await response.text() };
      };

      const everything = await open(`/calendar.ics?token=${token}`);
      expect(everything.body).toContain("SUMMARY:Mine");
      expect(everything.body).toContain("SUMMARY:Theirs");
      const schedule = await open(`/calendar/my/${token}.ics`, { file: `${token}.ics` });
      expect(schedule.body).toContain("SUMMARY:Mine");
      expect(schedule.body).toContain(`https://lumenetwork.org/events/${mine}`);
      expect(schedule.body).not.toContain("Theirs");
      expect(everything.body + schedule.body).not.toContain("secret");

      expect(await open("/calendar.ics")).toMatchObject({ status: 404 });
      expect(await open(`/calendar.ics?token=${"x".repeat(20)}`)).toMatchObject({ status: 404 });
    });
  });

  test("one event's file is the event, or a 404", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "file-me@example.org");
      const [event] = await sql<{ id: string }[]>`
        insert into public.events (title, starts_at, duration_minutes, time_zone, host_id, meeting_url)
        values ('Just one', '2030-01-01T12:00:00Z', 60, 'UTC', ${viewerId}, 'https://meet.example.org/secret') returning id
      `;
      const { context } = createTestContext({ viewerId, sql });
      const open = (eventId: string) =>
        outcomeOf(() => fileLoader({ context, params: { eventId }, request: new Request("https://lumenetwork.org/x") } as never));
      const file = await ((await open(event!.id)) as Response).text();
      expect(file).toContain("DTSTART:20300101T120000Z");
      expect(file).not.toContain("secret");
      expect(await open("00000000-0000-4000-8000-000000000000")).toMatchObject({ status: 404 });
      expect(await open("nope")).toMatchObject({ status: 404 });
    });
  });
});
