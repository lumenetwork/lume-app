/**
 * Reads the old lumenetwork.org WordPress database dump into `user_archive` members and Gathering
 * registrations for `executeLegacyLumeImport`. Members come from `users` and `usermeta`;
 * registrations from Gravity Forms' `gf_entry` tables (the older `rg_lead` tables hold copies).
 * Pure, like `legacy-import.ts`, so it runs in Vitest and Node CLIs alike.
 */
import {
  parseSqlInsertStatements,
  stripHtmlKeepingParagraphs,
  type LegacyGatheringRegistrationRecord,
  type LegacyMemberRecord,
} from "./legacy-import.ts";
import { safePublicUrl } from "./public-url.ts";
import { normalizeEmail } from "./validation.ts";

/** The old site's Gathering registration forms, by Gravity Forms form ID. Other years had none. */
export const LUME_GATHERING_FORMS: Record<string, { year: number; gathering: string }> = {
  "1": { year: 2015, gathering: "Gathering 2015" },
  "8": { year: 2016, gathering: "Gathering 2016" },
  "11": { year: 2018, gathering: "Gathering 2018" },
  "14": { year: 2019, gathering: "Gathering 2019" },
  "15": { year: 2021, gathering: "Gathering 2021" },
  "17": { year: 2022, gathering: "Gathering 2022" },
  "20": { year: 2023, gathering: "Gathering 2023, Lisbon" },
  "21": { year: 2023, gathering: "Gathering 2023, Lisbon" },
  "22": { year: 2025, gathering: "Gathering 2025" },
  "24": { year: 2025, gathering: "Gathering 2025" },
};

/** Where the old site served `wp-content/uploads`, for photo URLs. */
export const LUME_UPLOADS_BASE_URL = "https://lumenetwork.org/site/uploads/";

type Row = Record<string, unknown>;

type GravityField = {
  id: number | string;
  type: string;
  label?: string;
  inputType?: string;
  inputs?: { id: string; label?: string }[] | null;
};

export type WordPressDump = {
  tablePrefix: string;
  users: Row[];
  /** usermeta by user ID, then meta_key. */
  userMeta: Map<string, Record<string, string>>;
  /** Attachment post ID to its `_wp_attached_file` path under uploads. */
  attachedFiles: Map<string, string>;
  gfFields: Map<string, GravityField[]>;
  gfEntries: Row[];
  /** gf_entry_meta by entry ID, then meta_key (the field or input ID). */
  gfEntryMeta: Map<string, Record<string, string>>;
};

const str = (value: unknown): string => (value === null || value === undefined ? "" : String(value).trim());
const orNull = (value: unknown): string | null => str(value) || null;

/** Reads the tables the import needs from a WordPress MySQL dump, whatever its table prefix. */
export function readWordPressDump(sqlText: string): WordPressDump {
  const byTable = new Map<string, Row[]>();
  let tablePrefix: string | null = null;
  for (const stmt of parseSqlInsertStatements(sqlText)) {
    const cols = stmt.columns ?? [];
    if (tablePrefix === null && stmt.table.endsWith("users") && cols.includes("user_login")) {
      tablePrefix = stmt.table.slice(0, -"users".length);
    }
    const rows = byTable.get(stmt.table) ?? [];
    for (const values of stmt.rows) {
      const row: Row = {};
      cols.forEach((col, idx) => (row[col] = values[idx]));
      rows.push(row);
    }
    byTable.set(stmt.table, rows);
  }
  if (tablePrefix === null) throw new Error("No WordPress users table found in the dump.");
  const table = (name: string) => byTable.get(tablePrefix + name) ?? [];

  const userMeta = new Map<string, Record<string, string>>();
  for (const row of table("usermeta")) {
    const id = str(row.user_id);
    const meta = userMeta.get(id) ?? {};
    meta[str(row.meta_key)] = row.meta_value === null ? "" : String(row.meta_value);
    userMeta.set(id, meta);
  }

  const attachedFiles = new Map<string, string>();
  for (const row of table("postmeta")) {
    if (str(row.meta_key) === "_wp_attached_file") attachedFiles.set(str(row.post_id), str(row.meta_value));
  }

  const gfFields = new Map<string, GravityField[]>();
  for (const row of table("gf_form_meta")) {
    try {
      const meta = JSON.parse(str(row.display_meta)) as { fields?: GravityField[] };
      gfFields.set(str(row.form_id), meta.fields ?? []);
    } catch {
      gfFields.set(str(row.form_id), []);
    }
  }

  const gfEntryMeta = new Map<string, Record<string, string>>();
  for (const row of table("gf_entry_meta")) {
    const id = str(row.entry_id);
    const meta = gfEntryMeta.get(id) ?? {};
    meta[str(row.meta_key)] = row.meta_value === null ? "" : String(row.meta_value);
    gfEntryMeta.set(id, meta);
  }

  return {
    tablePrefix,
    users: table("users"),
    userMeta,
    attachedFiles,
    gfFields,
    gfEntries: table("gf_entry"),
    gfEntryMeta,
  };
}

/** Reads a WordPress `YYYY-MM-DD[ HH:MM:SS]` value, stored in UTC, as a Date. */
function parseWordPressDate(raw: unknown): Date | null {
  const text = str(raw);
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?$/.exec(text);
  if (!match || match[1] === "0000") return null;
  const [, y, mo, d, h = "00", mi = "00", s = "00"] = match;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** A website as a safe http(s) URL; bare domains such as `example.org` get `https://`. */
function normalizeWebsite(raw: unknown): string | null {
  const text = str(raw);
  if (!text) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text.replace(/^\/+/, "")}`;
  return safePublicUrl(withScheme);
}

function normalizeRate(raw: unknown): string | null {
  const text = str(raw);
  return /^\d+(\.\d{1,2})?$/.test(text) ? text : null;
}

/** Builds `user_archive` member records from the dump's users and their usermeta. */
export function normalizeWordPressMembers(
  dump: WordPressDump,
  options: { legacySource?: string; uploadsBaseUrl?: string } = {},
): { members: LegacyMemberRecord[]; warnings: string[] } {
  const legacySource = options.legacySource ?? "lume_sql";
  const uploadsBase = options.uploadsBaseUrl ?? LUME_UPLOADS_BASE_URL;
  const userIds = new Set(dump.users.map((u) => str(u.ID)));
  const warnings: string[] = [];
  const members: LegacyMemberRecord[] = [];

  for (const user of dump.users) {
    const id = str(user.ID);
    const meta = dump.userMeta.get(id) ?? {};
    const email = normalizeEmail(str(user.user_email));
    if (!email) warnings.push(`Member ${id}: no valid email.`);

    const firstName = orNull(meta.first_name);
    const lastName = orNull(meta.last_name);
    const displayName =
      str(user.display_name) || [firstName, lastName].filter(Boolean).join(" ") || str(user.user_login) || `Member ${id}`;

    const city = str(meta.address_city);
    const state = str(meta.address_state);
    const location = [city, state && state !== city ? state : ""].filter(Boolean).join(", ") || null;
    const country = str(meta.address_country).toUpperCase();

    const photoFile = dump.attachedFiles.get(str(meta.user_photo_id));
    const legacyAvatarUrl = photoFile ? safePublicUrl(new URL(photoFile, uploadsBase).toString()) : null;
    if (str(meta.user_photo_id) && !photoFile) warnings.push(`Member ${id}: photo attachment ${meta.user_photo_id} not found.`);

    const expiry = parseWordPressDate(meta.membership_expiry);
    const referrer = str(meta.membership_referrer);

    members.push({
      legacySource,
      legacyId: id,
      email,
      firstName,
      lastName,
      displayName,
      legacyAvatarUrl,
      bio: stripHtmlKeepingParagraphs(str(meta.description)) || null,
      location,
      countryCode: /^[A-Z]{2}$/.test(country) ? country : null,
      legacyJoinedAt: parseWordPressDate(user.user_registered),
      // The old site marked memberships that never expire with the year 3000.
      legacyExpiresAt: expiry && expiry.getUTCFullYear() < 2900 ? expiry : null,
      nickname: orNull(meta.nickname),
      organization: orNull(meta.organisation),
      website: normalizeWebsite(user.user_url),
      membershipType: orNull(meta.membership_type),
      membershipRate: normalizeRate(meta.membership_rate),
      membershipReferrerLegacyId: referrer && referrer !== id && userIds.has(referrer) ? referrer : null,
      lastAccessAt: parseWordPressDate(meta.user_lastaccess),
    });
  }

  return { members, warnings };
}

type FormLayout = {
  first: string[];
  last: string[];
  email: string[];
  products: GravityField[];
  partnerQuantity: string | null;
  partnerName: string | null;
};

function layoutOf(fields: GravityField[]): FormLayout {
  const layout: FormLayout = { first: [], last: [], email: [], products: [], partnerQuantity: null, partnerName: null };
  for (const field of fields) {
    const id = String(field.id);
    const label = (field.label ?? "").trim();
    if (field.type === "name") {
      layout.first.push(`${id}.3`);
      layout.last.push(`${id}.6`);
    } else if (field.type === "text" && /^first name/i.test(label)) {
      layout.first.push(id);
    } else if (field.type === "text" && /^last name/i.test(label)) {
      layout.last.push(id);
    } else if (field.type === "email" || (/e-?mail/i.test(label) && !/paypal/i.test(label))) {
      layout.email.push(id);
    } else if (field.type === "product" && /partner/i.test(label)) {
      layout.partnerQuantity = `${id}.3`;
    } else if (field.type === "product" && field.inputType !== "price") {
      layout.products.push(field);
    } else if (field.type === "textarea" && /partner.*name/i.test(label)) {
      layout.partnerName = id;
    }
  }
  return layout;
}

const firstValue = (meta: Record<string, string>, keys: string[]) =>
  keys.map((k) => str(meta[k])).find(Boolean) ?? "";

/** The first ticket product chosen on the entry, without its price. */
function ticketOf(meta: Record<string, string>, products: GravityField[]): string | null {
  for (const field of products) {
    const id = String(field.id);
    if (field.inputType === "singleproduct") {
      const quantity = Number(str(meta[`${id}.3`]));
      if (quantity > 0) return orNull(meta[`${id}.1`]) ?? orNull(field.label);
    } else {
      const chosen = str(meta[id]).replace(/\|[\d.]*$/, "").trim();
      if (chosen) return chosen;
    }
  }
  return null;
}

function splitName(full: string): { firstName: string | null; lastName: string | null } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: null, lastName: null };
  return { firstName: parts[0]!, lastName: parts.slice(1).join(" ") || null };
}

const PAYMENT_RANK: Record<string, number> = { Paid: 0, Processing: 1 };
const rankOf = (status: string | null) => (status ? (PAYMENT_RANK[status] ?? 2) : 2);

/**
 * Builds Gathering registrations: one per person per Gathering, from their best entry (Paid, then
 * Processing, then any other status, earliest first). Refunded and trashed entries are skipped.
 * An entry links to the member whose email it gives, else to the signed-in member who made it.
 */
export function normalizeGatheringRegistrations(
  dump: WordPressDump,
  members: LegacyMemberRecord[],
  options: { legacySource?: string; forms?: Record<string, { year: number; gathering: string }> } = {},
): { registrations: LegacyGatheringRegistrationRecord[]; warnings: string[]; skipped: Record<string, number> } {
  const legacySource = options.legacySource ?? "lume_sql";
  const forms = options.forms ?? LUME_GATHERING_FORMS;
  const memberById = new Map(members.map((m) => [m.legacyId, m]));
  const memberByEmail = new Map(members.filter((m) => m.email).map((m) => [m.email!, m.legacyId]));
  const nameKey = (first: string | null, last: string | null) =>
    [first, last].filter(Boolean).join(" ").toLowerCase().replace(/\s+/g, " ").trim();
  const membersByName = new Map<string, string[]>();
  for (const m of members) {
    const key = nameKey(m.firstName, m.lastName);
    if (key) membersByName.set(key, [...(membersByName.get(key) ?? []), m.legacyId]);
  }

  const warnings: string[] = [];
  const skipped = { refunded: 0, trashed: 0, duplicates: 0 };
  const best = new Map<string, LegacyGatheringRegistrationRecord>();
  const layouts = new Map<string, FormLayout>();

  const keep = (key: string, candidate: LegacyGatheringRegistrationRecord) => {
    const current = best.get(key);
    if (!current) {
      best.set(key, candidate);
      return;
    }
    skipped.duplicates++;
    const better =
      rankOf(candidate.paymentStatus) - rankOf(current.paymentStatus) ||
      candidate.registeredAt.getTime() - current.registeredAt.getTime();
    if (better < 0) best.set(key, candidate);
  };

  for (const entry of dump.gfEntries) {
    const formId = str(entry.form_id);
    const form = forms[formId];
    if (!form) continue;
    if (str(entry.status) !== "active") {
      skipped.trashed++;
      continue;
    }
    const paymentStatus = orNull(entry.payment_status);
    if (paymentStatus === "Refunded") {
      skipped.refunded++;
      continue;
    }
    const registeredAt = parseWordPressDate(entry.date_created);
    const entryId = str(entry.id);
    if (!registeredAt) {
      warnings.push(`Entry ${entryId}: no valid date, skipped.`);
      continue;
    }

    const layout = layouts.get(formId) ?? layoutOf(dump.gfFields.get(formId) ?? []);
    layouts.set(formId, layout);
    const meta = dump.gfEntryMeta.get(entryId) ?? {};

    const email = normalizeEmail(firstValue(meta, layout.email));
    const createdBy = str(entry.created_by);
    const memberLegacyId = (email && memberByEmail.get(email)) || (memberById.has(createdBy) ? createdBy : null);
    const member = memberLegacyId ? memberById.get(memberLegacyId) : undefined;
    const firstName = orNull(firstValue(meta, layout.first)) ?? member?.firstName ?? null;
    const lastName = orNull(firstValue(meta, layout.last)) ?? member?.lastName ?? null;

    const name = nameKey(firstName, lastName);
    const personKey = memberLegacyId ? `m:${memberLegacyId}` : email ? `e:${email}` : name ? `n:${name}` : `x:${entryId}`;
    keep(`${form.year}|${personKey}`, {
      legacySource,
      legacyEntryId: entryId,
      gatheringYear: form.year,
      gathering: form.gathering,
      memberLegacyId,
      firstName,
      lastName,
      ticket: ticketOf(meta, layout.products),
      paymentStatus,
      registeredAt,
    });

    // A partner bought on the same entry, named in a free-text field.
    const partnerName = layout.partnerName ? str(meta[layout.partnerName]) : "";
    if (layout.partnerQuantity && Number(str(meta[layout.partnerQuantity])) > 0 && partnerName) {
      const partner = splitName(stripHtmlKeepingParagraphs(partnerName).split("\n")[0]!);
      const matches = membersByName.get(nameKey(partner.firstName, partner.lastName)) ?? [];
      const partnerLegacyId = matches.length === 1 ? matches[0]! : null;
      const partnerKey = partnerLegacyId
        ? `m:${partnerLegacyId}`
        : `n:${nameKey(partner.firstName, partner.lastName) || `${entryId}-partner`}`;
      keep(`${form.year}|${partnerKey}`, {
        legacySource,
        legacyEntryId: `${entryId}-partner`,
        gatheringYear: form.year,
        gathering: form.gathering,
        memberLegacyId: partnerLegacyId,
        firstName: partner.firstName,
        lastName: partner.lastName,
        ticket: "Partner",
        paymentStatus,
        registeredAt,
      });
    }
  }

  const registrations = [...best.values()].sort(
    (a, b) => a.gatheringYear - b.gatheringYear || a.registeredAt.getTime() - b.registeredAt.getTime(),
  );
  return { registrations, warnings, skipped };
}
