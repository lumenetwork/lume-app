import { describe, expect, test } from "vitest";

import {
  normalizeGatheringRegistrations,
  normalizeWordPressMembers,
  readWordPressDump,
} from "./legacy-wordpress";

const nameField = { id: 2, type: "name", label: "Name", inputs: [{ id: "2.3" }, { id: "2.6" }] };
const formMeta = JSON.stringify({
  fields: [
    nameField,
    { id: 7, type: "email", label: "Email" },
    { id: 4, type: "product", inputType: "singleproduct", label: "Ticket" },
    { id: 8, type: "product", inputType: "singleproduct", label: "Bringing a partner?" },
    { id: 9, type: "textarea", label: "My partners name is:" },
  ],
});

const DUMP = String.raw`
# WordPress MySQL database migration
INSERT INTO ${"`"}wp9_users${"`"} ( ${"`"}ID${"`"}, ${"`"}user_login${"`"}, ${"`"}user_email${"`"}, ${"`"}user_url${"`"}, ${"`"}user_registered${"`"}, ${"`"}display_name${"`"}) VALUES
(10, 'ada.l', 'Ada@Example.org', 'example.org/ada', '2014-02-07 03:04:05', 'Ada Lovelace'),
(11, 'grace', 'grace@example.org', 'javascript:alert(1)', '2015-01-01 00:00:00', 'Grace Hopper'),
(12, 'alan', 'alan@example.org', '', '2016-06-06 00:00:00', 'Alan Turing');
INSERT INTO ${"`"}wp9_usermeta${"`"} ( ${"`"}umeta_id${"`"}, ${"`"}user_id${"`"}, ${"`"}meta_key${"`"}, ${"`"}meta_value${"`"}) VALUES
(1, 10, 'first_name', 'Ada'),
(2, 10, 'last_name', 'Lovelace'),
(3, 10, 'description', 'First line &amp; more.\r\n\r\nSecond <i>paragraph</i>.'),
(4, 10, 'address_city', 'London'),
(5, 10, 'address_state', 'Greater London'),
(6, 10, 'address_country', 'gb'),
(7, 10, 'user_photo_id', '500'),
(8, 10, 'membership_expiry', '3000-01-01'),
(9, 10, 'membership_referrer', '11'),
(10, 10, 'membership_type', 'nofee'),
(11, 10, 'membership_rate', '0.01'),
(12, 10, 'organisation', 'Analytical Engines'),
(13, 10, 'user_lastaccess', '2024-05-01'),
(14, 10, 'nickname', 'ada.l'),
(15, 11, 'first_name', 'Grace'),
(16, 11, 'last_name', 'Hopper'),
(17, 11, 'membership_expiry', '2022-03-13'),
(18, 11, 'membership_referrer', '11'),
(19, 11, 'membership_rate', ''),
(20, 12, 'first_name', 'Alan'),
(21, 12, 'last_name', 'Turing'),
(22, 12, 'membership_referrer', '999');
INSERT INTO ${"`"}wp9_postmeta${"`"} ( ${"`"}meta_id${"`"}, ${"`"}post_id${"`"}, ${"`"}meta_key${"`"}, ${"`"}meta_value${"`"}) VALUES
(1, 500, '_wp_attached_file', 'avatars/ada.jpg');
INSERT INTO ${"`"}wp9_gf_form_meta${"`"} ( ${"`"}form_id${"`"}, ${"`"}display_meta${"`"}) VALUES
(14, '${formMeta.replace(/'/g, "''")}');
INSERT INTO ${"`"}wp9_gf_entry${"`"} ( ${"`"}id${"`"}, ${"`"}form_id${"`"}, ${"`"}date_created${"`"}, ${"`"}created_by${"`"}, ${"`"}status${"`"}, ${"`"}payment_status${"`"}) VALUES
(100, 14, '2019-03-01 10:00:00', 10, 'active', 'Processing'),
(101, 14, '2019-03-02 10:00:00', 10, 'active', 'Paid'),
(102, 14, '2019-03-03 10:00:00', 11, 'active', 'Refunded'),
(103, 14, '2019-03-04 10:00:00', 10, 'active', 'Paid'),
(104, 14, '2019-03-05 10:00:00', NULL, 'active', NULL),
(105, 14, '2019-03-06 10:00:00', 12, 'trash', 'Paid'),
(106, 99, '2019-03-06 10:00:00', 12, 'active', 'Paid');
INSERT INTO ${"`"}wp9_gf_entry_meta${"`"} ( ${"`"}id${"`"}, ${"`"}form_id${"`"}, ${"`"}entry_id${"`"}, ${"`"}meta_key${"`"}, ${"`"}meta_value${"`"}) VALUES
(1, 14, 100, '7', 'ada@example.org'),
(2, 14, 101, '7', 'ada@example.org'),
(3, 14, 101, '2.3', 'Ada'),
(4, 14, 101, '2.6', 'Lovelace'),
(5, 14, 101, '4.1', 'Ticket'),
(6, 14, 101, '4.3', '1'),
(7, 14, 101, '8.3', '1'),
(8, 14, 101, '9', 'Alan Turing'),
(9, 14, 103, '7', 'grace@example.org'),
(10, 14, 103, '2.3', 'Grace'),
(11, 14, 104, '7', 'visitor@example.org'),
(12, 14, 104, '2.3', 'Vera'),
(13, 14, 104, '2.6', 'Visitor');
`;

const FORMS = { "14": { year: 2019, gathering: "Gathering 2019" } };

describe("normalizeWordPressMembers", () => {
  const dump = readWordPressDump(DUMP);
  const { members, warnings } = normalizeWordPressMembers(dump, { uploadsBaseUrl: "https://old.example.org/uploads/" });
  const ada = members.find((m) => m.legacyId === "10")!;
  const grace = members.find((m) => m.legacyId === "11")!;
  const alan = members.find((m) => m.legacyId === "12")!;

  test("finds the table prefix and every user", () => {
    expect(dump.tablePrefix).toBe("wp9_");
    expect(members.map((m) => m.legacyId)).toEqual(["10", "11", "12"]);
    expect(warnings).toEqual([]);
  });

  test("maps usermeta into the archive's fields", () => {
    expect(ada).toMatchObject({
      email: "ada@example.org",
      firstName: "Ada",
      lastName: "Lovelace",
      displayName: "Ada Lovelace",
      location: "London, Greater London",
      countryCode: "GB",
      legacyAvatarUrl: "https://old.example.org/uploads/avatars/ada.jpg",
      legacyJoinedAt: new Date("2014-02-07T03:04:05Z"),
      nickname: "ada.l",
      organization: "Analytical Engines",
      website: "https://example.org/ada",
      membershipType: "nofee",
      membershipRate: "0.01",
      membershipReferrerLegacyId: "11",
      lastAccessAt: new Date("2024-05-01T00:00:00Z"),
    });
  });

  test("keeps bio paragraphs, decodes entities and drops tags", () => {
    expect(ada.bio).toBe("First line & more.\n\nSecond paragraph.");
  });

  test("treats the year-3000 expiry as never expiring", () => {
    expect(ada.legacyExpiresAt).toBeNull();
    expect(grace.legacyExpiresAt).toEqual(new Date("2022-03-13T00:00:00Z"));
  });

  test("drops unsafe websites, self-referrals, unknown referrers and empty rates", () => {
    expect(grace.website).toBeNull();
    expect(grace.membershipReferrerLegacyId).toBeNull();
    expect(grace.membershipRate).toBeNull();
    expect(alan.membershipReferrerLegacyId).toBeNull();
  });
});

describe("normalizeGatheringRegistrations", () => {
  const dump = readWordPressDump(DUMP);
  const { members } = normalizeWordPressMembers(dump);
  const { registrations, skipped } = normalizeGatheringRegistrations(dump, members, { forms: FORMS });
  const byEntry = new Map(registrations.map((r) => [r.legacyEntryId, r]));

  test("keeps one registration per person per Gathering, preferring Paid, then the earliest", () => {
    expect(byEntry.get("101")).toMatchObject({
      memberLegacyId: "10",
      gatheringYear: 2019,
      gathering: "Gathering 2019",
      firstName: "Ada",
      lastName: "Lovelace",
      ticket: "Ticket",
      paymentStatus: "Paid",
      registeredAt: new Date("2019-03-02T10:00:00Z"),
    });
    expect(byEntry.has("100")).toBe(false);
    expect(byEntry.has("102")).toBe(false);
    expect(skipped).toEqual({ refunded: 1, trashed: 1, duplicates: 1 });
  });

  test("links by the form's email before the signed-in member", () => {
    // Ada was signed in when entry 103 registered Grace.
    expect(byEntry.get("103")).toMatchObject({ memberLegacyId: "11", firstName: "Grace", paymentStatus: "Paid" });
  });

  test("keeps non-members by name, without linking them", () => {
    expect(byEntry.get("104")).toMatchObject({ memberLegacyId: null, firstName: "Vera", lastName: "Visitor", paymentStatus: null });
  });

  test("adds a named partner, linked when exactly one member has that name", () => {
    expect(byEntry.get("101-partner")).toMatchObject({
      memberLegacyId: "12",
      firstName: "Alan",
      lastName: "Turing",
      ticket: "Partner",
    });
  });

  test("ignores forms that aren't Gathering registrations", () => {
    expect(byEntry.has("106")).toBe(false);
  });
});
