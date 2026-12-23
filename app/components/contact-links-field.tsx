import { useState } from "react";

import { CONTACT_LINK_KINDS, CONTACT_LINK_LABEL_MAX, CONTACT_LINKS_MAX, type ContactLink } from "~/lib/contact-links";

/** The profile form's list of links, one row each, read back by `parseContactLinkFields`. */
export function ContactLinksField({ initial }: { initial: ContactLink[] }) {
  const [links, setLinks] = useState<ContactLink[]>(
    initial.length > 0 ? initial : [{ kind: "website", label: "Website", url: "" }],
  );
  const change = (index: number, changes: Partial<ContactLink>) =>
    setLinks((current) => current.map((link, i) => (i === index ? { ...link, ...changes } : link)));

  return (
    <div className="space-y-2">
      {links.map((link, index) => (
        <div key={index} className="grid gap-2 sm:grid-cols-[140px_160px_1fr_auto]">
          <select
            name="contactLinkKind"
            aria-label="Kind of link"
            value={link.kind}
            onChange={(e) => change(index, { kind: e.target.value as ContactLink["kind"] })}
            className="field py-1.5 text-sm"
          >
            {CONTACT_LINK_KINDS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            name="contactLinkLabel"
            aria-label="Link label"
            value={link.label}
            onChange={(e) => change(index, { label: e.target.value })}
            placeholder="Label"
            maxLength={CONTACT_LINK_LABEL_MAX}
            className="field text-sm"
          />
          <input
            name="contactLinkUrl"
            aria-label="Link address"
            value={link.url}
            onChange={(e) => change(index, { url: e.target.value })}
            placeholder="https://..."
            className="field text-sm"
          />
          <button
            type="button"
            onClick={() => setLinks((current) => current.filter((_, i) => i !== index))}
            className="btn btn-secondary btn-sm"
          >
            Remove
          </button>
        </div>
      ))}
      {links.length < CONTACT_LINKS_MAX && (
        <button
          type="button"
          onClick={() => setLinks((current) => [...current, { kind: "website", label: "Link", url: "" }])}
          className="cursor-pointer text-xs font-bold link"
        >
          + Add contact link
        </button>
      )}
    </div>
  );
}
