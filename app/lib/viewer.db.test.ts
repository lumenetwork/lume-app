import { expect, test } from "vitest";

import { addAuthUser, addMember, connectTestDb, describeDb } from "./test-db";
import { getViewerAccess } from "./viewer-access.server";
import { getViewerZone } from "./viewer-zone.server";

describeDb("what the signed-in viewer may do, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("an account's status, Admin role and unclaimed archive record decide its access", async () => {
    await inRolledBackTransaction(async (tx) => {
      const email = "access@example.org";
      expect(await getViewerAccess(tx, null)).toMatchObject({ status: "visitor", nextWelcomePath: "/sign-in" });

      const noProfile = await addAuthUser(tx, "access-new@example.org");
      expect(await getViewerAccess(tx, { userId: noProfile, email: "access-new@example.org" })).toMatchObject({
        status: "pending",
        isAdmin: false,
        nextWelcomePath: "/pending",
      });

      const id = await addMember(tx, email);
      await tx`insert into public.user_roles (profile_id, role_key) values (${id}, 'admin')`;
      expect(await getViewerAccess(tx, { userId: id, email })).toMatchObject({
        status: "active",
        isAdmin: true,
        hasUnclaimedArchive: false,
        nextWelcomePath: "/welcome/profile",
      });

      await tx`insert into public.user_archive (legacy_id, email, display_name) values ('access-test', ${email}, 'Ann')`;
      expect(await getViewerAccess(tx, { userId: id, email: "Access@Example.org" })).toMatchObject({
        hasUnclaimedArchive: true,
        nextWelcomePath: "/claim",
      });

      // A deactivated account keeps neither.
      await tx`update public.profiles set status = 'deactivated' where id = ${id}`;
      expect(await getViewerAccess(tx, { userId: id, email })).toMatchObject({
        status: "deactivated",
        isAdmin: false,
        hasUnclaimedArchive: false,
        nextWelcomePath: "/deactivated",
      });
    });
  });

  test("times show in the profile's zone, else the browser's from its cookie, else the fallback", async () => {
    await inRolledBackTransaction(async (tx) => {
      const id = await addMember(tx, "zone@example.org");
      const zone = (cookie: string | null) => getViewerZone(tx, id, cookie);

      expect(await zone("a=1; tz=Asia%2FTokyo")).toEqual({ zone: "Asia/Tokyo", source: "browser" });
      // Browsers still report some zones by their old names.
      expect(await zone("tz=Asia%2FCalcutta")).toEqual({ zone: "Asia/Kolkata", source: "browser" });
      for (const cookie of [null, "", "tz=Mars%2FBase", "tz=%E0%A4%A", "xtz=Asia%2FTokyo"]) {
        expect(await zone(cookie)).toEqual({ zone: "America/New_York", source: "fallback" });
      }
      await tx`update public.profiles set time_zone = 'Europe/Lisbon' where id = ${id}`;
      expect(await zone("tz=Asia%2FTokyo")).toEqual({ zone: "Europe/Lisbon", source: "profile" });
    });
  });
});
