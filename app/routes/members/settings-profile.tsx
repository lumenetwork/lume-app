import { useState } from "react";
import { data, Form, Link, useNavigation } from "react-router";

import { OrgAffiliationPicker } from "~/components/org-affiliation-picker";
import { PhotoCropper } from "~/components/photo-cropper";
import { AdminSurveyBuilderPanel, SurveyFormFields } from "~/components/survey-form";
import { countries } from "~/content/countries";
import { servicesContext } from "~/context";
import { mediaUrl } from "~/lib/media";
import {
  createOrganization,
  getOwnProfileEditorData,
  saveOwnPrivateAddress,
  saveOwnProfileEditorData,
} from "~/lib/profiles.server";
import {
  parseAdminSurveyMutation,
  parsePrivateAddressForm,
  parseProfileEditForm,
  parseSurveyAnswersFromFormData,
  type ContactLink,
} from "~/lib/survey";
import { applyAdminSurveyMutation, listSurveyQuestions } from "~/lib/survey.server";
import { requireActiveMember } from "~/middleware/services.server";
import type { Route } from "./+types/settings-profile";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Profile & Survey" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const access = await services.access();
  const url = new URL(request.url);
  const editSurveyMode = access.isAdmin && url.searchParams.get("editSurvey") === "1";

  const editor = await getOwnProfileEditorData(services.db(), services.viewer!.userId, {
    includeHiddenSurvey: editSurveyMode,
  });
  if (!editor) throw new Response("Not found", { status: 404 });

  return {
    ...editor,
    isAdmin: access.isAdmin,
    editSurveyMode,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const access = await services.access();
  const userId = services.viewer!.userId;
  const sql = services.db();
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "save_profile");

  if (intent === "create_org") {
    const created = await createOrganization(sql, userId, {
      name: String(form.get("orgName") ?? ""),
      websiteUrl: String(form.get("orgWebsite") ?? "").trim() || null,
      description: String(form.get("orgDescription") ?? ""),
      logoR2Key: String(form.get("orgLogoR2Key") ?? "").trim() || null,
    });
    if (!created.ok) {
      return data({ createOrgError: created.error }, { status: 400 });
    }
    return { createdOrg: created.organization };
  }

  if (intent === "admin_survey") {
    const parsedMutation = parseAdminSurveyMutation(form);
    if (!parsedMutation.ok) {
      return data({ adminSurveyError: parsedMutation.error }, { status: 400 });
    }
    const result = await applyAdminSurveyMutation(sql, access.isAdmin, parsedMutation.mutation);
    if (!result.ok) {
      return data({ adminSurveyError: result.error }, { status: result.status });
    }
    return { adminSurveyStatus: result.message };
  }

  if (intent === "save_private_address") {
    const parsed = parsePrivateAddressForm(form);
    if (!parsed.ok) {
      return data({ addressError: parsed.error }, { status: 400 });
    }
    await saveOwnPrivateAddress(sql, userId, parsed.value);
    return { addressSaved: true };
  }

  const questions = await listSurveyQuestions(sql, { includeHidden: false });
  const parsedProfile = parseProfileEditForm(form);
  const parsedSurvey = parseSurveyAnswersFromFormData(questions, form);

  if (!parsedProfile.ok || !parsedSurvey.ok) {
    return data(
      {
        profileErrors: parsedProfile.ok ? undefined : parsedProfile.errors,
        surveyErrors: parsedSurvey.ok ? undefined : parsedSurvey.errors,
      },
      { status: 400 },
    );
  }

  await saveOwnProfileEditorData(sql, userId, parsedProfile.value, questions, parsedSurvey.answers);
  return { profileSaved: true };
}

export default function SettingsProfile({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const { profile, privateAddress, affiliations, organizations, questions, answers } = loaderData;

  const [avatarKey, setAvatarKey] = useState<string>(profile.avatarR2Key ?? "");
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const [links, setLinks] = useState<ContactLink[]>(
    profile.contactLinks.length > 0
      ? profile.contactLinks
      : [{ kind: "website", label: "Website", url: "" }],
  );

  async function uploadCroppedAvatar(cropped: File | null) {
    setCropFile(null);
    if (!cropped) return;
    setAvatarError(null);
    setAvatarUploading(true);
    try {
      const form = new FormData();
      form.set("file", cropped);
      const res = await fetch("/upload/photo", { method: "POST", body: form });
      const payload = (await res.json()) as { key?: string; error?: string };
      if (!res.ok || !payload.key) {
        setAvatarError(payload.error ?? "Could not upload photo.");
        return;
      }
      setAvatarKey(payload.key);
    } catch {
      setAvatarError("Could not upload photo.");
    } finally {
      setAvatarUploading(false);
    }
  }

  const profileSaved = Boolean(actionData && "profileSaved" in actionData && actionData.profileSaved);
  const addressSaved = Boolean(actionData && "addressSaved" in actionData && actionData.addressSaved);
  const profileErrors =
    actionData && "profileErrors" in actionData ? actionData.profileErrors : undefined;
  const surveyErrors =
    actionData && "surveyErrors" in actionData ? actionData.surveyErrors : undefined;
  const addressError =
    actionData && "addressError" in actionData ? actionData.addressError : undefined;
  const adminSurveyStatus =
    actionData && "adminSurveyStatus" in actionData ? actionData.adminSurveyStatus : undefined;
  const adminSurveyError =
    actionData && "adminSurveyError" in actionData ? actionData.adminSurveyError : undefined;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e3e3e3] pb-4">
        <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
          <span className="rounded bg-brand px-3 py-1.5 text-white">Profile &amp; Survey</span>
          <Link
            to="/settings/account"
            className="rounded border border-[#ccc] px-3 py-1.5 text-ink no-underline hover:border-brand"
          >
            Privacy &amp; Account
          </Link>
          <Link
            to={`/members/${profile.id}`}
            className="rounded border border-[#ccc] px-3 py-1.5 text-ink no-underline hover:border-brand"
          >
            View My Public Profile
          </Link>
        </div>

        {loaderData.isAdmin && (
          <Link
            to={loaderData.editSurveyMode ? "/settings/profile" : "/settings/profile?editSurvey=1"}
            className="rounded border border-brand px-3 py-1.5 text-sm font-medium text-brand no-underline hover:bg-brand hover:text-white"
          >
            {loaderData.editSurveyMode ? "Exit Survey Builder" : "Edit Survey Questions (Admin)"}
          </Link>
        )}
      </div>

      {loaderData.editSurveyMode && (
        <AdminSurveyBuilderPanel
          questions={questions}
          statusMessage={adminSurveyStatus}
          errorMessage={adminSurveyError}
        />
      )}

      {cropFile && (
        <PhotoCropper file={cropFile} shape="circle" onDone={(f) => void uploadCroppedAvatar(f)} />
      )}

      <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
        <h1 className="text-heading-1 font-medium text-brand-dark">Your member profile</h1>
        <p className="mt-1 text-sm text-muted">
          Shared with active members in the Directory and on your profile page.
        </p>

        {profileSaved && (
          <p role="status" className="mt-4 rounded bg-[#f2f8f1] px-4 py-2 text-sm text-brand-dark">
            Profile and survey responses saved.
          </p>
        )}

        <Form method="post" className="mt-6 space-y-8">
          <input type="hidden" name="intent" value="save_profile" />
          <input type="hidden" name="avatarR2Key" value={avatarKey} />

          <div className="flex flex-wrap items-center gap-5">
            {avatarKey ? (
              <img
                src={mediaUrl(avatarKey)}
                alt="Profile avatar preview"
                className="h-20 w-20 rounded-full border border-[#e3e3e3] object-cover"
              />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-full bg-brand/15 text-xl font-bold text-brand-dark">
                {(profile.firstName[0] ?? "") + (profile.lastName[0] ?? "")}
              </div>
            )}

            <div className="space-y-1.5 text-sm">
              <label className="block font-bold text-muted">Profile photo (JPG/PNG/WebP, max 5 MB)</label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) setCropFile(selected);
                    e.target.value = "";
                  }}
                />
                {avatarKey && (
                  <button
                    type="button"
                    onClick={() => setAvatarKey("")}
                    className="cursor-pointer text-xs text-muted underline hover:text-red-700"
                  >
                    Remove photo
                  </button>
                )}
              </div>
              {avatarUploading && <p className="text-xs text-muted">Uploading photo…</p>}
              {avatarError && (
                <p role="alert" className="text-xs text-red-700">
                  {avatarError}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-bold text-muted">
              First Name *
              <input
                name="firstName"
                required
                defaultValue={profile.firstName}
                className="field mt-1"
              />
              {profileErrors?.firstName && (
                <span className="mt-1 block text-xs font-normal text-red-700">
                  {profileErrors.firstName}
                </span>
              )}
            </label>
            <label className="block text-sm font-bold text-muted">
              Last Name *
              <input
                name="lastName"
                required
                defaultValue={profile.lastName}
                className="field mt-1"
              />
              {profileErrors?.lastName && (
                <span className="mt-1 block text-xs font-normal text-red-700">
                  {profileErrors.lastName}
                </span>
              )}
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="block text-sm font-bold text-muted">
              City or Region *
              <input
                name="location"
                required
                defaultValue={profile.location}
                placeholder="e.g., Boulder, Colorado"
                className="field mt-1"
              />
              {profileErrors?.location && (
                <span className="mt-1 block text-xs font-normal text-red-700">
                  {profileErrors.location}
                </span>
              )}
            </label>
            <label className="block text-sm font-bold text-muted">
              Country *
              <select
                name="countryCode"
                required
                defaultValue={profile.countryCode}
                className="field mt-1 py-1.5 text-[14px]"
              >
                {countries.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-bold text-muted">
              Time Zone (IANA) *
              <input
                name="timeZone"
                required
                defaultValue={profile.timeZone}
                className="field mt-1"
              />
            </label>
          </div>

          <label className="block text-sm font-bold text-muted">
            Short card bio (max 200 characters)
            <input
              name="shortBio"
              maxLength={200}
              defaultValue={profile.shortBio}
              placeholder="A brief headline shown on your Directory card"
              className="field mt-1"
            />
          </label>

          <label className="block text-sm font-bold text-muted">
            About / Introduction
            <textarea
              name="introduction"
              maxLength={5000}
              defaultValue={profile.introduction}
              placeholder="What brings you to adult development and collaborative inquiry?"
              className="field mt-1 h-28"
            />
          </label>

          <div className="space-y-3 border-t border-[#eee] pt-6">
            <h2 className="text-heading-3 font-medium text-brand-dark">How to reach me</h2>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input type="checkbox" name="showEmail" defaultChecked={profile.showEmail} />
              <span>
                Show my email (<strong>{profile.email}</strong>) on my member profile
              </span>
            </label>

            {profileErrors?.contactLinks && (
              <p role="alert" className="text-sm text-red-700">
                {profileErrors.contactLinks}
              </p>
            )}

            <div className="space-y-2">
              {links.map((link, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-[140px_160px_1fr_auto]">
                  <select
                    name="contactLinkKind"
                    value={link.kind}
                    onChange={(e) => {
                      const val = e.target.value as ContactLink["kind"];
                      setLinks((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, kind: val } : item)),
                      );
                    }}
                    className="field py-1.5 text-sm"
                  >
                    <option value="website">Website</option>
                    <option value="linkedin">LinkedIn</option>
                    <option value="mastodon">Mastodon</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    name="contactLinkLabel"
                    value={link.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLinks((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, label: val } : item)),
                      );
                    }}
                    placeholder="Label"
                    maxLength={60}
                    className="field text-sm"
                  />
                  <input
                    name="contactLinkUrl"
                    value={link.url}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLinks((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, url: val } : item)),
                      );
                    }}
                    placeholder="https://..."
                    className="field text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                    className="cursor-pointer rounded border border-[#ccc] px-3 py-1.5 text-xs text-muted hover:border-red-600 hover:text-red-700"
                  >
                    Remove
                  </button>
                </div>
              ))}
              {links.length < 6 && (
                <button
                  type="button"
                  onClick={() =>
                    setLinks((prev) => [...prev, { kind: "website", label: "Link", url: "" }])
                  }
                  className="cursor-pointer text-xs font-bold text-brand hover:underline"
                >
                  + Add contact link
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3 border-t border-[#eee] pt-6">
            <h2 className="text-heading-3 font-medium text-brand-dark">Organization affiliations</h2>
            <p className="text-xs text-muted">
              Search for an existing organization or add a new one to connect your work.
            </p>
            <OrgAffiliationPicker
              organizations={organizations}
              initialAffiliations={affiliations.map((a) => ({
                organizationId: a.organizationId,
                name: a.name,
                roleTitle: a.roleTitle,
              }))}
            />
          </div>

          <div className="space-y-4 border-t border-[#eee] pt-6">
            <h2 className="text-heading-3 font-medium text-brand-dark">Adult-Development Survey</h2>
            <p className="text-xs text-muted">
              Helps peers discover shared lineages, practices, and ways to collaborate.
            </p>
            <SurveyFormFields questions={questions} answers={answers} errors={surveyErrors} />
          </div>

          <button type="submit" disabled={busy || avatarUploading} className="btn disabled:opacity-60">
            {busy ? "Saving..." : "Save profile & survey"}
          </button>
        </Form>
      </section>

      <section className="rounded-md border border-[#d9d5c8] bg-[#fcfbf7] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-heading-2 font-medium text-brand-dark">Private mailing address</h2>
          <span className="rounded bg-[#ebe6d8] px-2.5 py-0.5 text-xs font-bold text-[#5a513b]">
            Admin / 501(c)(3) records only · Never shown to other members
          </span>
        </div>
        <p className="mt-1 text-sm text-muted">
          Stored separately from your Directory profile solely for Lume Network’s US 501(c)(3)
          nonprofit compliance and Admin export.
        </p>

        {addressSaved && (
          <p role="status" className="mt-4 rounded bg-[#f2f8f1] px-4 py-2 text-sm text-brand-dark">
            Private mailing address saved.
          </p>
        )}
        {addressError && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {addressError}
          </p>
        )}

        <Form method="post" className="mt-5 space-y-4">
          <input type="hidden" name="intent" value="save_private_address" />
          <label className="block text-sm font-bold text-muted">
            Street address line 1
            <input
              name="addressLine1"
              maxLength={200}
              defaultValue={privateAddress.addressLine1}
              className="field mt-1"
            />
          </label>
          <label className="block text-sm font-bold text-muted">
            Street address line 2 (optional)
            <input
              name="addressLine2"
              maxLength={200}
              defaultValue={privateAddress.addressLine2}
              className="field mt-1"
            />
          </label>
          <div className="grid gap-4 md:grid-cols-4">
            <label className="block text-sm font-bold text-muted">
              City
              <input
                name="city"
                maxLength={120}
                defaultValue={privateAddress.city}
                className="field mt-1"
              />
            </label>
            <label className="block text-sm font-bold text-muted">
              State / Province
              <input
                name="stateRegion"
                maxLength={120}
                defaultValue={privateAddress.stateRegion}
                className="field mt-1"
              />
            </label>
            <label className="block text-sm font-bold text-muted">
              Postal code
              <input
                name="postalCode"
                maxLength={40}
                defaultValue={privateAddress.postalCode}
                className="field mt-1"
              />
            </label>
            <label className="block text-sm font-bold text-muted">
              Country
              <select
                name="addressCountryCode"
                defaultValue={privateAddress.countryCode}
                className="field mt-1 py-1.5 text-[14px]"
              >
                {countries.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="submit" disabled={busy} className="btn disabled:opacity-60">
            {busy ? "Saving..." : "Save private mailing address"}
          </button>
        </Form>
      </section>
    </div>
  );
}
