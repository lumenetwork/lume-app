import { expect, test } from "vitest";

import type { Db } from "./db.server";
import { emailMembers } from "./notify.server";
import type { PostmarkMessage } from "./postmark.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

describeDb("emailing members against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("one failed send doesn't stop the rest, and only those sent are counted", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = [];
      for (const name of ["first", "broken", "last"]) ids.push(await addMember(tx, `${name}-notify@example.org`));
      const tried: string[] = [];
      const send = async ({ to }: { to: string }) => {
        tried.push(to);
        return to.startsWith("broken")
          ? { ok: false as const, status: 503, error: "down" }
          : { ok: true as const, simulated: true, messageId: "m" };
      };
      const message = () => ({ subject: "Hi", textBody: "Hello" });
      expect(await emailMembers(tx, send, [...ids, ids[0]!], { stream: "outbound", tag: "t" }, message)).toBe(2);
      expect(tried.sort()).toEqual(["broken-notify@example.org", "first-notify@example.org", "last-notify@example.org"]);
    });
  });

  async function confirm(tx: Db, id: string) {
    const sent: Omit<PostmarkMessage, "from">[] = [];
    await emailMembers(
      tx,
      async (message) => (sent.push(message), { ok: true, simulated: true, messageId: "m" }),
      [id],
      { stream: "notifications-stream", choice: "rsvp_confirmation", tag: "rsvp-confirmation" },
      (recipient) => ({ subject: `Hi ${recipient.firstName}`, textBody: "", attachments: [{ name: "invite.ics", contentType: "text/calendar", content: "x" }] }),
    );
    return sent;
  }

  test("RSVP confirmations are on by default, carry their invitation, and stop once turned off", async () => {
    await inRolledBackTransaction(async (tx) => {
      const id = await addMember(tx, "rsvp-confirm@example.org", { firstName: "Ada", lastName: "Lovelace" });
      await tx`insert into public.member_preferences (profile_id) values (${id})`;
      const sent = await confirm(tx, id);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ to: "rsvp-confirm@example.org", subject: "Hi Ada", stream: "notifications-stream" });
      expect(sent[0]!.attachments).toHaveLength(1);

      await tx`update public.member_preferences set email_choices = array['newsletter'] where profile_id = ${id}`;
      expect(await confirm(tx, id)).toHaveLength(0);
    });
  });
});
