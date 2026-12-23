import { describe, expect, test } from "vitest";

import { contactEmail, receiveContactMessage } from "./contact.server";
import type { Db } from "./db.server";

const contact = {
  firstName: "Ada",
  lastName: "Rivera",
  email: "ada@example.org",
  phone: null,
  message: "Hello there, a question about Lume.",
};

describe("receiveContactMessage without a database", () => {
  const noDatabase = (() => Promise.reject(new Error("connection refused"))) as unknown as Db;

  test("fails where messages must be saved, before emailing", async () => {
    let sends = 0;
    const send = async () => ({ ok: true as const, simulated: false, messageId: String(++sends) });
    const receiving = receiveContactMessage(noDatabase, send, contact, { to: "team@example.org", requireSave: true });
    await expect(receiving).rejects.toThrow("connection refused");
    expect(sends).toBe(0);
  });

  test("elsewhere, counts a message as received if its email went out", async () => {
    const options = { to: "team@example.org", requireSave: false };
    const sent = async () => ({ ok: true as const, simulated: false, messageId: "1" });
    expect(await receiveContactMessage(noDatabase, sent, contact, options)).toEqual({ received: true, emailed: true });
    const failed = async () => ({ ok: false as const, status: 503, error: "down" });
    expect(await receiveContactMessage(noDatabase, failed, contact, options)).toEqual({ received: false, emailed: false });
  });
});

describe("contactEmail", () => {

  test("names the sender in the subject and replies to them", () => {
    const email = contactEmail(contact, "team@example.org");
    expect(email).toMatchObject({
      to: "team@example.org",
      replyTo: '"Ada Rivera" <ada@example.org>',
      subject: "Lume contact from Ada Rivera",
      stream: "outbound",
      tag: "contact-form",
    });
    expect(email.textBody).toBe("Name: Ada Rivera\nEmail: ada@example.org\n\nHello there, a question about Lume.");
  });

  test("quotes the sender's name, so a comma in it doesn't start another address", () => {
    const { replyTo } = contactEmail({ ...contact, lastName: 'O"Neil, PhD' }, "team@example.org");
    expect(replyTo).toBe('"Ada ONeil, PhD" <ada@example.org>');
  });

  test("includes the phone number only when given", () => {
    expect(contactEmail({ ...contact, phone: "+1 555 0100" }, "t@example.org").textBody).toContain(
      "Phone: +1 555 0100",
    );
  });
});
