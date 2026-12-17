import { describe, expect, test } from "vitest";

import { listRecentContactSubmissions, receiveContactMessage } from "./contact.server";
import type { PostmarkMessage, SendEmailResult } from "./postmark.server";
import { connectTestDb, testDbReachable } from "./test-db";

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("receiving contact-form messages against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  const contact = {
    firstName: "Contact",
    lastName: "Tester",
    email: "contact-tester@example.org",
    phone: "+1 555 0100",
    message: "Testing the contact form end to end.",
  };
  const options = { to: "team@example.org", requireSave: true };

  test("a delivered message is saved and marked emailed", async () => {
    await inRolledBackTransaction(async (tx) => {
      const sent: Omit<PostmarkMessage, "from">[] = [];
      const send = async (m: Omit<PostmarkMessage, "from">): Promise<SendEmailResult> => {
        sent.push(m);
        return { ok: true, simulated: true, messageId: "x" };
      };

      expect(await receiveContactMessage(tx, send, contact, options)).toEqual({ received: true, emailed: true });
      expect(sent.map((m) => m.subject)).toEqual(["Lume contact from Contact Tester"]);

      const [row] = (await listRecentContactSubmissions(tx)).filter((c) => c.email === contact.email);
      expect(row).toMatchObject({ name: "Contact Tester", phone: "+1 555 0100", emailed: true });
    });
  });

  test("a message whose email fails still counts as received, marked not emailed", async () => {
    await inRolledBackTransaction(async (tx) => {
      const send = async (): Promise<SendEmailResult> => ({ ok: false, status: 503, error: "down" });

      expect(await receiveContactMessage(tx, send, contact, options)).toEqual({ received: true, emailed: false });

      const [row] = (await listRecentContactSubmissions(tx)).filter((c) => c.email === contact.email);
      expect(row).toMatchObject({ message: contact.message, emailed: false });
    });
  });
});
