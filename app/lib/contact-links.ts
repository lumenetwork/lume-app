/** The links under "How to reach me" on a member's profile. */
import { textFields } from "~/lib/form-fields";
import { safePublicUrl } from "~/lib/public-url";

export const CONTACT_LINKS_MAX = 6;
export const CONTACT_LINK_LABEL_MAX = 60;

export const CONTACT_LINK_KINDS = [
  { value: "website", label: "Website", defaultLinkLabel: "Website" },
  { value: "linkedin", label: "LinkedIn", defaultLinkLabel: "LinkedIn" },
  { value: "mastodon", label: "Mastodon", defaultLinkLabel: "Mastodon" },
  { value: "other", label: "Other", defaultLinkLabel: "Link" },
] as const;

export type ContactLinkKind = (typeof CONTACT_LINK_KINDS)[number]["value"];

export type ContactLink = { kind: ContactLinkKind; label: string; url: string };

/** A link ready to save or show, or null when its address isn't a public web one. */
function toContactLink(raw: { kind?: unknown; label?: unknown; url?: unknown }): ContactLink | null {
  const url = safePublicUrl(raw.url);
  if (!url) return null;
  const kind = CONTACT_LINK_KINDS.find((k) => k.value === raw.kind) ?? CONTACT_LINK_KINDS.at(-1)!;
  const label = typeof raw.label === "string" ? raw.label.trim().slice(0, CONTACT_LINK_LABEL_MAX) : "";
  return { kind: kind.value, label: label || kind.defaultLinkLabel, url };
}

/** Reads `profiles.contact_links`, leaving out anything that isn't a link. */
export function readContactLinks(stored: unknown): ContactLink[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((item) => toContactLink(Object(item)) ?? []);
}

/** The links in the profile form, skipping rows with no address; null when an address isn't a public web one. */
export function parseContactLinkFields(form: FormData): ContactLink[] | null {
  const kinds = textFields(form, "contactLinkKind");
  const labels = textFields(form, "contactLinkLabel");
  const links = textFields(form, "contactLinkUrl")
    .slice(0, CONTACT_LINKS_MAX)
    .flatMap((url, i) => (url ? [toContactLink({ kind: kinds[i], label: labels[i], url })] : []));
  return links.every((link) => link !== null) ? links : null;
}
