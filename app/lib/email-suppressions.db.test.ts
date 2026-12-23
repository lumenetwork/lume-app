import { expect, test } from "vitest";

import { DEFAULT_EMAIL_CHOICES, type EmailChoice, type PostmarkStream } from "./email-choices";
import { deliverableRecipients } from "./notify.server";
import { addMember, connectTestDb, describeDb } from "./test-db";
import { applySuppressionEvent } from "./email-suppressions.server";

describeDb("Postmark's suppressions, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("a suppressed address gets no more email on that stream, and its choices show it, until it's lifted", async () => {
    await inRolledBackTransaction(async (tx) => {
      const email = "suppressed@example.org";
      const id = await addMember(tx, email);
      await tx`
        insert into public.member_preferences (profile_id, email_choices) values (${id}, ${DEFAULT_EMAIL_CHOICES}::text[])
      `;
      const event = (stream: PostmarkStream, suppressSending: boolean) => ({
        email,
        stream,
        suppressSending,
        reason: "SpamComplaint",
        origin: "Recipient",
        changedAt: new Date(),
      });
      const reaches = async (stream: PostmarkStream, choice?: EmailChoice) =>
        (await deliverableRecipients(tx, [id], { stream, choice })).length > 0;
      const choices = async () => {
        const [row] = await tx<{ choices: string[] }[]>`
          select email_choices as choices from public.member_preferences where profile_id = ${id}
        `;
        return row!.choices;
      };

      expect(await reaches("broadcast", "newsletter")).toBe(true);
      await applySuppressionEvent(tx, event("broadcast", true));
      await applySuppressionEvent(tx, event("broadcast", true));
      expect(await reaches("broadcast")).toBe(false);
      expect(await reaches("outbound")).toBe(true);
      expect(await choices()).not.toContain("newsletter");
      expect(await choices()).toContain("mention");

      await applySuppressionEvent(tx, event("notifications-stream", true));
      await applySuppressionEvent(tx, event("broadcast", false));
      expect(await reaches("notifications-stream")).toBe(false);
      expect(await reaches("broadcast")).toBe(true);

      // Account email isn't a choice, so suppressing its stream changes none.
      const before = await choices();
      await applySuppressionEvent(tx, event("outbound", true));
      expect(await reaches("outbound")).toBe(false);
      expect(await choices()).toEqual(before);
    });
  });
});
