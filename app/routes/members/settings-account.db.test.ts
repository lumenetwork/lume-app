import { expect, test, vi } from "vitest";

import { EMAIL_CHOICES } from "~/lib/email-choices";
import type { SupabaseClient } from "~/lib/supabase.server";
import { addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { createTestContext, postTo } from "~/lib/test-services";
import { action, loader } from "./settings-account";

describeDb("My settings, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("saves which preferences are ticked, starting from everything on", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "settings@example.org");
      const { context } = createTestContext({ viewerId, sql });
      const load = () => loader({ context } as never);

      expect(await load()).toMatchObject({
        showInDirectory: true,
        allowDirectMessages: true,
        showActivity: true,
        emailChoices: EMAIL_CHOICES.map((c) => c.key),
      });

      expect(
        await postTo(action, { intent: "preferences", showActivity: "on", emailChoice: "newsletter" }, { context }),
      ).toEqual({ status: 200, data: { saved: true } });
      expect(await load()).toMatchObject({
        showInDirectory: false,
        allowDirectMessages: false,
        showActivity: true,
        emailChoices: ["newsletter"],
      });
    });
  });

  test("refuses an intent it doesn't know, leaving the preferences alone", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "settings@example.org");
      const { context } = createTestContext({ viewerId, sql });
      expect(await postTo(action, { intent: "mute_everything" }, { context })).toMatchObject({ status: 400 });
      expect(await loader({ context } as never)).toMatchObject({ showInDirectory: true });
    });
  });

  test("closes the account only once it's confirmed, and signs out", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "settings@example.org");
      const signOut = vi.fn();
      const supabase = { auth: { signOut } } as unknown as SupabaseClient;
      const { context } = createTestContext({ viewerId, sql, services: { supabase } });
      const status = async () => (await sql`select status from public.profiles where id = ${viewerId}`)[0]!.status;

      expect(await postTo(action, { intent: "deactivate", confirm: "yes" }, { context })).toMatchObject({ status: 400 });
      expect(await status()).toBe("active");
      expect(signOut).not.toHaveBeenCalled();
      expect(await postTo(action, { intent: "deactivate", confirm: "DEACTIVATE" }, { context })).toMatchObject({ location: "/" });
      expect(await status()).toBe("deactivated");
      expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    });
  });
});
