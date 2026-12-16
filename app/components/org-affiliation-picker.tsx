import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import { searchOrganizations, type OrgOption } from "~/lib/survey";

type InitialAffiliation = {
  organizationId: string;
  name: string;
  roleTitle: string;
};

type CreateOrgResponse =
  | { createdOrg: OrgOption; createOrgError?: undefined }
  | { createOrgError: string; createdOrg?: undefined };

/**
 * Searchable multi-organization affiliation picker with inline Organization creation.
 * Emits paired `affiliationOrgId` and `affiliationRoleTitle` hidden inputs inside the parent `<Form>`.
 */
export function OrgAffiliationPicker({
  organizations,
  initialAffiliations,
}: {
  organizations: OrgOption[];
  initialAffiliations: InitialAffiliation[];
}) {
  const [catalog, setCatalog] = useState<OrgOption[]>(organizations);
  const [selected, setSelected] = useState<InitialAffiliation[]>(initialAffiliations);
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const [newName, setNewName] = useState("");
  const [newWebsite, setNewWebsite] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [logoKey, setLogoKey] = useState<string>("");
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);

  const orgFetcher = useFetcher<CreateOrgResponse>();

  useEffect(() => {
    setCatalog(organizations);
  }, [organizations]);

  useEffect(() => {
    const org = orgFetcher.data?.createdOrg;
    if (!org) return;
    setCatalog((prev) => (prev.some((o) => o.id === org.id) ? prev : [...prev, org]));
    setSelected((prev) =>
      prev.some((item) => item.organizationId === org.id)
        ? prev
        : [...prev, { organizationId: org.id, name: org.name, roleTitle: "" }],
    );
    setNewName("");
    setNewWebsite("");
    setNewDesc("");
    setLogoKey("");
    setShowCreate(false);
    setQuery("");
  }, [orgFetcher.data]);

  const selectedIds = new Set(selected.map((s) => s.organizationId));
  const matches = query.trim()
    ? searchOrganizations(catalog, query, 8).filter((o) => !selectedIds.has(o.id))
    : [];

  function addOrg(org: OrgOption) {
    if (selectedIds.has(org.id)) return;
    setSelected((prev) => [...prev, { organizationId: org.id, name: org.name, roleTitle: "" }]);
    setQuery("");
  }

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    setLogoError(null);
    setLogoUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/upload/photo", { method: "POST", body: form });
      const body = (await res.json()) as { key?: string; error?: string };
      if (!res.ok || !body.key) {
        setLogoError(body.error ?? "Logo upload failed.");
        return;
      }
      setLogoKey(body.key);
    } catch {
      setLogoError("Logo upload failed.");
    } finally {
      setLogoUploading(false);
    }
  }

  function submitNewOrg() {
    const fd = new FormData();
    fd.set("intent", "create_org");
    fd.set("orgName", newName);
    fd.set("orgWebsite", newWebsite);
    fd.set("orgDescription", newDesc);
    if (logoKey) fd.set("orgLogoR2Key", logoKey);
    void orgFetcher.submit(fd, { method: "post", action: "/settings/profile" });
  }

  return (
    <div className="space-y-4">
      {selected.length > 0 && (
        <div className="space-y-3">
          {selected.map((item, idx) => (
            <div
              key={item.organizationId}
              className="rounded border border-[#e3e3e3] bg-[#f9faf8] p-3"
            >
              <input type="hidden" name="affiliationOrgId" value={item.organizationId} />
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm text-brand-dark">{item.name}</strong>
                <button
                  type="button"
                  onClick={() =>
                    setSelected((prev) =>
                      prev.filter((row) => row.organizationId !== item.organizationId),
                    )
                  }
                  className="cursor-pointer text-xs text-muted underline hover:text-red-700"
                >
                  Remove
                </button>
              </div>
              <label className="mt-2 block text-xs text-muted">
                <span>Role or relationship (optional)</span>
                <input
                  type="text"
                  name="affiliationRoleTitle"
                  maxLength={160}
                  value={item.roleTitle}
                  onChange={(e) => {
                    const value = e.target.value;
                    setSelected((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, roleTitle: value } : row)),
                    );
                  }}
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
            onClick={() => setShowCreate((v) => !v)}
            className="cursor-pointer rounded border border-[#ccc] px-3 py-2 text-sm text-ink hover:border-brand"
          >
            {showCreate ? "Close" : "+ Add Organization"}
          </button>
        </div>

        {matches.length > 0 && (
          <ul
            aria-label="Organization suggestions"
            className="divide-y divide-[#eee] rounded border border-[#e3e3e3] bg-white"
          >
            {matches.map((org) => (
              <li key={org.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div>
                  <span className="font-medium text-ink">{org.name}</span>
                  {org.websiteUrl && (
                    <span className="ml-2 text-xs text-muted">{org.websiteUrl}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => addOrg(org)}
                  className="cursor-pointer text-xs font-bold text-brand hover:underline"
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        )}

        {query.trim() && matches.length === 0 && !showCreate && (
          <p className="text-xs text-muted">
            No matching organization found. Click <strong>+ Add Organization</strong> to create one.
          </p>
        )}
      </div>

      {showCreate && (
        <div className="space-y-3 rounded border border-[#d6e4dc] bg-[#f7faf8] p-4">
          <p className="text-sm font-bold text-brand-dark">Add a new organization</p>
          {orgFetcher.data?.createOrgError && (
            <p role="alert" className="text-sm text-red-700">
              {orgFetcher.data.createOrgError}
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block text-xs font-bold text-muted">
              Name *
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={120}
                className="field mt-1"
              />
            </label>
            <label className="block text-xs font-bold text-muted">
              Website (https://...)
              <input
                type="url"
                value={newWebsite}
                onChange={(e) => setNewWebsite(e.target.value)}
                placeholder="https://example.org"
                className="field mt-1"
              />
            </label>
          </div>
          <label className="block text-xs font-bold text-muted">
            Short description
            <textarea
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              maxLength={500}
              className="field mt-1 h-20"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <label className="text-muted">
              Logo (optional, PNG/JPG):{" "}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void uploadLogo(e.target.files?.[0])}
              />
              {logoUploading && <span className="ml-2">Uploading…</span>}
              {logoKey && <span className="ml-2 text-brand-dark">Uploaded ✓</span>}
              {logoError && <span className="ml-2 text-red-700">{logoError}</span>}
            </label>
            <button
              type="button"
              disabled={orgFetcher.state !== "idle" || logoUploading}
              onClick={submitNewOrg}
              className="btn disabled:opacity-60"
            >
              {orgFetcher.state !== "idle" ? "Saving…" : "Save organization"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
