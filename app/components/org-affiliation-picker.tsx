import { useEffect, useEffectEvent, useState } from "react";
import { useFetcher } from "react-router";

import { TextAreaField, TextField } from "~/components/form-fields";
import { FieldError } from "~/components/messages";
import { IMAGE_TYPES, useImageUpload } from "~/components/use-image-upload";
import { type OrgOption, searchOrganizations } from "~/lib/organizations";
import { ROLE_TITLE_MAX } from "~/lib/profile-limits";

type ListedOrganization = { organizationId: string; name: string; roleTitle: string };

/**
 * The profile form's list of the member's organizations: they search for one to add, or create it.
 * Each is a pair of fields, `affiliationOrgId` and `affiliationRoleTitle`, in the parent `<Form>`.
 */
export function OrgAffiliationPicker({
  organizations,
  initialAffiliations,
}: {
  organizations: OrgOption[];
  initialAffiliations: ListedOrganization[];
}) {
  const [listed, setListed] = useState(initialAffiliations);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [createdCount, setCreatedCount] = useState(0);

  const isListed = (org: { id: string }) => listed.some((item) => item.organizationId === org.id);
  const matches = query.trim() ? searchOrganizations(organizations, query, 8).filter((org) => !isListed(org)) : [];

  function list(org: { id: string; name: string }) {
    if (!isListed(org)) setListed([...listed, { organizationId: org.id, name: org.name, roleTitle: "" }]);
    setQuery("");
  }

  function listCreated(org: OrgOption) {
    list(org);
    setCreating(false);
    setCreatedCount(createdCount + 1);
  }

  return (
    <div className="space-y-4">
      {listed.length > 0 && (
        <div className="space-y-3">
          {listed.map((item) => (
            <div key={item.organizationId} className="border border-border-subtle panel p-3">
              <input type="hidden" name="affiliationOrgId" value={item.organizationId} />
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm text-ink">{item.name}</strong>
                <button
                  type="button"
                  onClick={() => setListed(listed.filter((other) => other !== item))}
                  className="cursor-pointer text-xs text-ink-muted underline hover:text-ink"
                >
                  Remove
                </button>
              </div>
              <label className="mt-2 block text-xs text-ink-muted">
                <span>Role or relationship (optional)</span>
                <input
                  type="text"
                  name="affiliationRoleTitle"
                  maxLength={ROLE_TITLE_MAX}
                  value={item.roleTitle}
                  onChange={(e) =>
                    setListed(listed.map((other) => (other === item ? { ...item, roleTitle: e.target.value } : other)))
                  }
                  placeholder="e.g., Founder, Faculty, Affiliated practitioner"
                  className="field mt-1 text-sm"
                />
              </label>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search organizations to add…"
            aria-label="Search organizations"
            className="field flex-1"
          />
          <button
            type="button"
            onClick={() => setCreating(!creating)}
            className="cursor-pointer border border-border-control px-3 py-2 text-sm text-ink hover:border-accent"
          >
            {creating ? "Close" : "+ Add Organization"}
          </button>
        </div>

        {matches.length > 0 && (
          <ul
            aria-label="Organization suggestions"
            className="divide-y divide-border-subtle border border-border-subtle bg-surface"
          >
            {matches.map((org) => (
              <li key={org.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div>
                  <span className="font-medium text-ink">{org.name}</span>
                  {org.websiteUrl && <span className="ml-2 text-xs text-ink-muted">{org.websiteUrl}</span>}
                </div>
                <button type="button" onClick={() => list(org)} className="cursor-pointer text-xs font-bold link">
                  Add
                </button>
              </li>
            ))}
          </ul>
        )}

        {query.trim() && matches.length === 0 && !creating && (
          <p className="text-xs text-ink-muted">
            No matching organization found. Click <strong>+ Add Organization</strong> to create one.
          </p>
        )}
      </div>

      <NewOrganization key={createdCount} open={creating} onCreated={listCreated} />
    </div>
  );
}

/**
 * Fields for an organization that isn't there yet. It's inside the profile's form, so it sends itself
 * with a fetcher instead of being a form of its own. While closed it keeps what's been typed, and still
 * reports an organization whose save was under way.
 */
function NewOrganization({ open, onCreated }: { open: boolean; onCreated: (organization: OrgOption) => void }) {
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const logo = useImageUpload("", "Logo upload failed.");
  const fetcher = useFetcher<{ createdOrg?: OrgOption; createOrgError?: string }>();
  const saving = fetcher.state !== "idle";

  const created = fetcher.data?.createdOrg;
  const reportCreated = useEffectEvent(onCreated);
  useEffect(() => {
    if (created) reportCreated(created);
  }, [created]);

  function save() {
    const fields = {
      intent: "create_org",
      orgName: name,
      orgWebsite: website,
      orgDescription: description,
      orgLogoR2Key: logo.key,
    };
    void fetcher.submit(fields, { method: "post", action: "/settings/profile" });
  }

  if (!open) return null;
  return (
    <div className="space-y-3 border border-border-subtle panel p-4">
      <p className="text-subhead">Add a new organization</p>
      <FieldError>{fetcher.data?.createOrgError}</FieldError>
      <div className="grid gap-3 md:grid-cols-2">
        <TextField label="Name *" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        <TextField
          label="Website (https://...)"
          type="url"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          placeholder="https://example.org"
        />
      </div>
      <TextAreaField
        label="Short description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={500}
        className="h-20"
      />
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <label className="text-ink-muted">
          Logo (optional, PNG/JPG):{" "}
          <input
            type="file"
            accept={IMAGE_TYPES}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void logo.upload(file);
            }}
          />
          {logo.uploading && <span className="ml-2">Uploading…</span>}
          {logo.key && <span className="ml-2 text-ink">Uploaded ✓</span>}
          {logo.error && (
            <span role="alert" className="ml-2 field-error">
              {logo.error}
            </span>
          )}
        </label>
        <button type="button" disabled={saving || logo.uploading} onClick={save} className="btn">
          {saving ? "Saving…" : "Save organization"}
        </button>
      </div>
    </div>
  );
}
