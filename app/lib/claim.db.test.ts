import { expect, test } from "vitest";

import { getActivityHistory, getActivityHistorySummary } from "./activity-history.server";
import { claimArchive } from "./archive-claim.server";
import type { AuthEvent } from "./auth-events.server";
import type { Db } from "./db.server";
import { addOrganizationByName, getArchiveOrganizationSuggestion } from "./organizations.server";
import { resolvePostSignIn } from "./post-sign-in.server";
import { getSignUpDraft } from "./sign-up-drafts.server";
import { addAuthUser, addMember, connectTestDb, describeDb } from "./test-db";

describeDb("claiming an archive record at sign-in, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();
  const email = "returning-member@example.org";
  const longBio = `Long-time practitioner. ${"x".repeat(300)}`;

  async function archive(tx: Db) {
    const [row] = await tx<{ id: string }[]>`
      insert into public.user_archive (
        legacy_id, email, first_name, last_name, display_name, bio, location, country_code, legacy_joined_at,
        website, organization
      )
      values (
        'claim-test', ${email}, 'Rae', 'Morgan', 'Rae Morgan', ${longBio}, 'Lisbon', 'PT', '2015-03-01',
        'https://rae.example.org/', ' Integral Institute '
      )
      returning id
    `;
    return row!.id;
  }

  test("sign-in claims the record, prefills the profile, and goes on to the welcome steps", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, email);
      const archiveId = await archive(tx);
      const events: AuthEvent[] = [];

      const next = await resolvePostSignIn(tx, { id: userId, email }, { record: async (e) => void events.push(e) });
      expect(next).toBe("/welcome/profile");
      expect(events).toEqual([{ kind: "claim", outcome: "succeeded", email, userId, detail: null }]);

      const [profile] = await tx`
        select first_name, last_name, display_name, short_bio, introduction, location, country_code,
               contact_links, status, activation_source, profile_completed_at, joined_at
        from public.profiles where id = ${userId}
      `;
      expect(profile!.joined_at.toISOString().slice(0, 10)).toBe("2015-03-01");
      expect(profile).toMatchObject({
        first_name: "Rae",
        last_name: "Morgan",
        display_name: "Rae Morgan",
        short_bio: null,
        introduction: longBio,
        location: "Lisbon",
        country_code: "PT",
        contact_links: [{ kind: "website", label: "Website", url: "https://rae.example.org/" }],
        status: "active",
        activation_source: "archive_claim",
        profile_completed_at: null,
      });

      const [claimed] = await tx`select claimed_by_user_id from public.user_archive where id = ${archiveId}`;
      expect(claimed).toEqual({ claimed_by_user_id: userId });
      expect(await tx`select 1 from public.member_preferences where profile_id = ${userId}`).toHaveLength(1);
      expect(await tx`select kind from public.membership_periods where profile_id = ${userId}`).toEqual([
        { kind: "complimentary_relaunch" },
      ]);
    });
  });

  test("a pending applicant keeps what they wrote, and their application is approved", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, email);
      await archive(tx);
      await tx`
        insert into public.profiles (id, email, first_name, last_name, display_name, introduction, status)
        values (${userId}, ${email}, 'Ray', 'Morgan-Lee', 'Ray Morgan-Lee', 'My own introduction.', 'pending')
      `;
      await tx`
        insert into public.applications (profile_id, introduction, location, country_code)
        values (${userId}, 'My own introduction.', 'Porto', 'PT')
      `;

      expect(await claimArchive(tx, { userId, email }, async () => {})).toBe(true);

      const [profile] = await tx`select first_name, introduction, location, status from public.profiles where id = ${userId}`;
      expect(profile).toEqual({ first_name: "Ray", introduction: "My own introduction.", location: "Lisbon", status: "active" });
      const [application] = await tx`select status from public.applications where profile_id = ${userId}`;
      expect(application).toEqual({ status: "approved" });
    });
  });

  test("what a returning member wrote on /sign-up awaits the welcome steps, not the profile or an application", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, email);
      await archive(tx);
      // The form takes any email, so the draft could be someone else's: claiming leaves it alone.
      await tx`
        insert into public.application_drafts (email, first_name, last_name, location, country_code, introduction)
        values (${email}, 'Rae', 'Morgan', 'Porto', 'PT', 'Thumb-typed on the Join page.')
      `;
      const notified: string[] = [];
      const options = { notifyAdminOnApplication: async (name: string) => void notified.push(name) };

      expect(await resolvePostSignIn(tx, { id: userId, email }, options)).toBe("/welcome/profile");
      const [profile] = await tx`select introduction, location from public.profiles where id = ${userId}`;
      expect(profile).toEqual({ introduction: longBio, location: "Lisbon" });
      expect(await getSignUpDraft(tx, email)).toEqual({
        firstName: "Rae",
        lastName: "Morgan",
        location: "Porto",
        countryCode: "PT",
        introduction: "Thumb-typed on the Join page.",
      });

      // Signing in again before finishing the welcome steps doesn't file it as an application.
      expect(await resolvePostSignIn(tx, { id: userId, email }, options)).toBe("/welcome/profile");
      expect(await tx`select 1 from public.applications where profile_id = ${userId}`).toHaveLength(0);
      expect(notified).toEqual([]);
      expect(await getSignUpDraft(tx, email)).not.toBeNull();
    });
  });

  test("an expired sign-up draft prefills nothing", async () => {
    await inRolledBackTransaction(async (tx) => {
      await tx`
        insert into public.application_drafts (email, first_name, last_name, location, country_code, introduction, expires_at)
        values (${email}, 'Rae', 'Morgan', 'Porto', 'PT', 'Too old.', now() - interval '1 minute')
      `;
      expect(await getSignUpDraft(tx, email)).toBeNull();
    });
  });

  test("the old organization is offered until the member adds it, reusing an organization of that name", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, email);
      await archive(tx);
      await tx`
        insert into public.organizations (slug, name) values ('integral-institute-test', 'integral institute')
      `;
      expect(await getArchiveOrganizationSuggestion(tx, userId)).toBeNull();

      await claimArchive(tx, { userId, email }, async () => {});
      expect(await getArchiveOrganizationSuggestion(tx, userId)).toBe("Integral Institute");

      await addOrganizationByName(tx, userId, "Integral Institute");
      const listed = await tx`
        select o.slug from public.profile_organizations po
        join public.organizations o on o.id = po.organization_id
        where po.profile_id = ${userId}
      `;
      expect(listed).toEqual([{ slug: "integral-institute-test" }]);
      expect(await getArchiveOrganizationSuggestion(tx, userId)).toBeNull();
    });
  });

  test("the old organization isn't offered once the welcome profile step is done", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, email);
      await archive(tx);
      await claimArchive(tx, { userId, email }, async () => {});
      await tx`update public.profiles set profile_completed_at = now() where id = ${userId}`;
      expect(await getArchiveOrganizationSuggestion(tx, userId)).toBeNull();
    });
  });

  test("claiming gives no second free year to someone who has had a term", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addMember(tx, email);
      await archive(tx);
      await tx`
        insert into public.membership_periods (profile_id, starts_at, ends_at, kind)
        values (${userId}, now() - interval '2 years', now() - interval '1 year', 'annual_contribution')
      `;
      await claimArchive(tx, { userId, email }, async () => {});
      expect(await tx`select kind from public.membership_periods where profile_id = ${userId}`).toEqual([{ kind: "annual_contribution" }]);
    });
  });

  test("a record is claimed once, and an application already declined stays declined", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addMember(tx, email, { status: "pending" });
      await archive(tx);
      await tx`
        insert into public.applications (profile_id, introduction, location, country_code, status)
        values (${userId}, 'Hello.', 'Porto', 'PT', 'declined')
      `;
      expect(await claimArchive(tx, { userId, email }, async () => {})).toBe(true);
      expect(await claimArchive(tx, { userId, email }, async () => {})).toBe(false);
      expect(await tx`select status from public.applications where profile_id = ${userId}`).toEqual([{ status: "declined" }]);
    });
  });

  test("nothing is claimed without a matching record or for a deactivated account", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, email);
      expect(await claimArchive(tx, { userId, email }, async () => {})).toBe(false);

      const archiveId = await archive(tx);
      await tx`insert into public.profiles (id, email, display_name, status) values (${userId}, ${email}, 'Gone', 'deactivated')`;
      expect(await claimArchive(tx, { userId, email }, async () => {})).toBe(false);
      const [row] = await tx`select claimed_by_user_id from public.user_archive where id = ${archiveId}`;
      expect(row).toEqual({ claimed_by_user_id: null });
    });
  });

  test("an email Lume doesn't know goes to /unrecognized-email", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, "stranger@example.org");
      expect(await resolvePostSignIn(tx, { id: userId, email: "stranger@example.org" })).toBe("/unrecognized-email");
    });
  });

  test("the claimed member's history counts and lists what came over", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, email);
      const archiveId = await archive(tx);
      const peer = await addMember(tx, "peer@example.org", { displayName: "Pat Peer" });
      const [thread] = await tx<{ id: string }[]>`
        insert into public.legacy_forum_threads (legacy_id, title, slug, author_archive_id)
        values ('t-claim-test', 'On growing edges', 'on-growing-edges', ${archiveId})
        returning id
      `;
      await tx`
        insert into public.legacy_forum_posts (legacy_id, thread_id, author_archive_id, body_markdown)
        values ('p-claim-test', ${thread!.id}, ${archiveId}, ${"A thoughtful reply. ".repeat(30)})
      `;
      await tx`
        insert into public.connections (source_archive_id, target_profile_id, strength, reason, origin)
        values (${archiveId}, ${peer}, 3, 'Old friends', 'sumapp')
      `;
      await tx`
        insert into public.legacy_events (legacy_id, title, starts_at, host_archive_id)
        values ('e-claim-test', 'Winter Salon', '2020-01-01', ${archiveId})
      `;
      await tx`
        insert into public.legacy_resources (legacy_id, title, summary, author_archive_id)
        values ('r-claim-test', 'A paper', '', ${archiveId})
      `;
      await tx`
        insert into public.legacy_survey_attributes (archive_id, legacy_source, question_key, question_label)
        values (${archiveId}, 'sumapp', 'lineages', 'Lineages')
      `;
      const photo = "00000000-0000-4000-8000-0000000c1a1d.png";
      await tx`
        insert into public.media_objects (r2_key, scope, filename, mime_type, byte_size)
        values (${photo}, 'members', 'rae.png', 'image/png', 64)
      `;
      await tx`update public.user_archive set avatar_r2_key = ${photo} where id = ${archiveId}`;
      expect(await getActivityHistorySummary(tx, userId)).toBeNull();

      await claimArchive(tx, { userId, email }, async () => {});
      // A connection made after the relaunch isn't history.
      await tx`
        insert into public.connections (source_profile_id, target_profile_id, strength, reason)
        values (${userId}, ${peer}, 2, 'Met again')
        on conflict do nothing
      `;

      expect(await getActivityHistorySummary(tx, userId)).toEqual({
        firstJoined: "2015",
        threads: 1,
        posts: 1,
        eventsHosted: 1,
        resources: 1,
        connections: 1,
      });
      expect(await tx`select uploader_id from public.media_objects where r2_key = ${photo}`).toEqual([{ uploader_id: userId }]);
      expect(await tx`select profile_id from public.legacy_survey_attributes where archive_id = ${archiveId}`).toEqual([
        { profile_id: userId },
      ]);
      const history = await getActivityHistory(tx, userId);
      expect(history!.threads).toEqual([expect.objectContaining({ title: "On growing edges" })]);
      expect(history!.posts[0]!.excerpt.endsWith("…")).toBe(true);
      expect(history!.connections).toEqual([expect.objectContaining({ name: "Pat Peer" })]);
    });
  });

  test("connections come over once each, keeping the closer depth, the member's own words, and none to themselves", async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await addAuthUser(tx, email);
      const archiveId = await archive(tx);
      const known = await addMember(tx, "known@example.org");
      const fresh = await addMember(tx, "fresh@example.org");
      const [ira, ona] = await tx<{ id: string }[]>`
        insert into public.user_archive (legacy_id, email, display_name)
        values ('claim-ira', 'ira@example.org', 'Ira'), ('claim-ona', 'ona@example.org', 'Ona')
        returning id
      `;
      await tx`insert into public.profiles (id, email, status) values (${userId}, ${email}, 'pending')`;
      await tx`
        insert into public.connections (source_profile_id, source_archive_id, target_profile_id, target_archive_id, strength, reason)
        values
          (${userId}, null, ${known}, null, 2, 'Met again'),
          (null, ${archiveId}, ${known}, null, 4, 'Old friends'),
          (${known}, null, ${userId}, null, 3, ''),
          (${known}, null, null, ${archiveId}, 1, 'From the forum'),
          (null, ${archiveId}, ${fresh}, null, 2, 'Pod'),
          (${userId}, null, null, ${archiveId}, 1, 'Myself'),
          (${userId}, null, null, ${ira!.id}, 1, 'Ira'),
          (null, ${archiveId}, null, ${ona!.id}, 2, 'Ona')
      `;

      await claimArchive(tx, { userId, email }, async () => {});

      const mine = await tx`
        select source_profile_id as source, coalesce(target_profile_id, target_archive_id) as target, strength, reason
        from public.connections
        where ${userId} in (source_profile_id, target_profile_id) or ${archiveId} in (source_archive_id, target_archive_id)
      `;
      expect(mine).toHaveLength(5);
      expect(mine).toEqual(
        expect.arrayContaining([
          { source: userId, target: known, strength: 4, reason: "Met again" },
          { source: known, target: userId, strength: 3, reason: "From the forum" },
          { source: userId, target: fresh, strength: 2, reason: "Pod" },
          { source: userId, target: ira!.id, strength: 1, reason: "Ira" },
          { source: userId, target: ona!.id, strength: 2, reason: "Ona" },
        ]),
      );
    });
  });
});
