import { describe, expect, test } from "vitest";

import { contactEmail } from "./contact.server";

describe("contactEmail", () => {
  const contact = {
    firstName: "Ada",
    lastName: "Rivera",
    email: "ada@example.org",
    phone: null,
    message: "Hello there, a question about Lume.",
  };

  test("names the sender in the subject and replies to them", () => {
    const email = contactEmail(contact, "team@example.org");
    expect(email).toMatchObject({
      to: "team@example.org",
      replyTo: "Ada Rivera <ada@example.org>",
      subject: "Lume contact from Ada Rivera",
      stream: "outbound",
      tag: "contact-form",
    });
    expect(email.textBody).toBe("Name: Ada Rivera\nEmail: ada@example.org\n\nHello there, a question about Lume.");
  });

  test("includes the phone number only when given", () => {
    expect(contactEmail({ ...contact, phone: "+1 555 0100" }, "t@example.org").textBody).toContain(
      "Phone: +1 555 0100",
    );
  });
});
