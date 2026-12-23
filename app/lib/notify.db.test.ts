import { expect, test } from "vitest";

import type { Db } from "./db.server";
import { emailMembers } from "./notify.server";
import type { PostmarkMessage } from "./postmark.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

describeDb("RSVP confirmations against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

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

  test("are on by default, carry their invitation, and stop once turned off", async () => {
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
