import { useState } from "react";
import { data, Form, Link, useNavigation } from "react-router";

import { OrgAffiliationPicker } from "~/components/org-affiliation-picker";
import { PhotoCropper } from "~/components/photo-cropper";
import { AdminSurveyBuilderPanel, SurveyFormFields } from "~/components/survey-form";
import { TimeZoneField } from "~/components/time-zone-field";
import { countries } from "~/content/countries";
import { servicesContext } from "~/context";
import { CONTACT_LINK_KINDS, CONTACT_LINK_LABEL_MAX, CONTACT_LINKS_MAX, type ContactLink } from "~/lib/contact-links";
import { multilineField, textField } from "~/lib/form-fields";
import { mediaUrl } from "~/lib/media";
import { parsePrivateAddressForm, parseProfileEditForm } from "~/lib/profile-form";
import { INTRODUCTION_MAX, SHORT_BIO_MAX } from "~/lib/profile-limits";
import {
  createOrganization,
  getOwnProfileEditorData,
  saveOwnPrivateAddress,
  saveOwnProfileEditorData,
} from "~/lib/profiles.server";
import { parseAdminSurveyMutation, parseSurveyAnswersFromFormData } from "~/lib/survey";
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
      name: textField(form, "orgName"),
      websiteUrl: textField(form, "orgWebsite") || null,
      description: multilineField(form, "orgDescription"),
      logoR2Key: textField(form, "orgLogoR2Key") || null,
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
      {loaderData.isAdmin && (
        <div className="flex justify-end">
          <Link
            to={loaderData.editSurveyMode ? "/settings/profile" : "/settings/profile?editSurvey=1"}
            className="border border-accent px-3 py-1.5 text-sm font-medium text-accent no-underline hover:bg-accent hover:text-white"
          >
            {loaderData.editSurveyMode ? "Exit Survey Builder" : "Edit Survey Questions (Admin)"}
          </Link>
        </div>
      )}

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

      <section className="panel p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-heading-1">Your member profile</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Shared with active members in the{" "}
              <Link to="/directory" className="link">
                Directory
              </Link>{" "}
              and on{" "}
              <Link to={`/members/${profile.id}`} className="link">
                your profile page
              </Link>
              .
            </p>
          </div>
          <Link to={`/members/${profile.id}`} draggable={false} className="btn btn-secondary btn-sm">
            Preview my profile
          </Link>
        </div>

        {profileSaved && (
          <p role="status" className="notice mt-4">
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
                className="h-20 w-20 rounded-full border border-border-subtle object-cover"
              />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-full bg-accent/15 text-xl font-bold text-ink">
                {(profile.firstName[0] ?? "") + (profile.lastName[0] ?? "")}
              </div>
            )}

            <div className="space-y-1.5 text-sm">
              <label className="block font-bold text-ink-muted">Profile photo (JPG/PNG/WebP, max 5 MB)</label>
              <div className="flex flex-wrap items-center gap-3">
                {/* The browser's own file control, hidden inside a button-styled label. It's cleared
                    once the cropper has the file, so its "No file chosen" would always show. */}
                <label className="btn btn-secondary btn-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
                  {avatarKey ? "Change photo" : "Choose photo"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    onChange={(e) => {
                      const selected = e.target.files?.[0];
                      if (selected) setCropFile(selected);
                      e.target.value = "";
                    }}
                  />
                </label>
                {avatarKey && (
                  <button
                    type="button"
                    onClick={() => setAvatarKey("")}
                    className="cursor-pointer text-xs text-ink-muted underline hover:text-ink"
                  >
                    Remove photo
                  </button>
                )}
              </div>
              {avatarUploading && <p className="text-xs text-ink-muted">Uploading photo…</p>}
              {avatarError && (
                <p role="alert" className="field-error">
                  {avatarError}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-medium text-ink">
              First Name *
              <input
                name="firstName"
                required
                defaultValue={profile.firstName}
                className="field mt-1"
              />
              {profileErrors?.firstName && (
                <span className="field-error block">
                  {profileErrors.firstName}
                </span>
              )}
            </label>
            <label className="block text-sm font-medium text-ink">
              Last Name *
              <input
                name="lastName"
                required
                defaultValue={profile.lastName}
                className="field mt-1"
              />
              {profileErrors?.lastName && (
                <span className="field-error block">
                  {profileErrors.lastName}
                </span>
              )}
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="block text-sm font-medium text-ink">
              City or Region *
              <input
                name="location"
                required
                defaultValue={profile.location}
                placeholder="e.g., Boulder, Colorado"
                className="field mt-1"
              />
              {profileErrors?.location && (
                <span className="field-error block">
                  {profileErrors.location}
                </span>
              )}
            </label>
            <label className="block text-sm font-medium text-ink">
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
            <div>
              <label htmlFor="profile-time-zone" className="block text-sm font-medium text-ink">
                Time Zone *
              </label>
              <TimeZoneField id="profile-time-zone" defaultValue={profile.timeZone} className="field mt-1" />
              {profileErrors?.timeZone && (
                <span className="field-error block">
                  {profileErrors.timeZone}
                </span>
              )}
            </div>
          </div>

          <label className="block text-sm font-medium text-ink">
            Short card bio (max 200 characters)
            <input
              name="shortBio"
              maxLength={SHORT_BIO_MAX}
              defaultValue={profile.shortBio}
              placeholder="A brief headline shown on your Directory card"
              className="field mt-1"
            />
          </label>

          <label className="block text-sm font-medium text-ink">
            About / Introduction
            <textarea
              name="introduction"
              maxLength={INTRODUCTION_MAX}
              defaultValue={profile.introduction}
              placeholder="What brings you to adult development and collaborative inquiry?"
              className="field mt-1 h-28"
            />
          </label>

          <div className="space-y-3 border-t border-border-subtle pt-6">
            <h2 className="text-heading-3">How to reach me</h2>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input type="checkbox" name="showEmail" defaultChecked={profile.showEmail} />
              <span>
                Show my email (<strong>{profile.email}</strong>) on my member profile
              </span>
            </label>

            {profileErrors?.contactLinks && (
              <p role="alert" className="field-error">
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
                    {CONTACT_LINK_KINDS.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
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
                    maxLength={CONTACT_LINK_LABEL_MAX}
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
                    className="btn btn-secondary btn-sm"
                  >
                    Remove
                  </button>
                </div>
              ))}
              {links.length < CONTACT_LINKS_MAX && (
                <button
                  type="button"
                  onClick={() =>
                    setLinks((prev) => [...prev, { kind: "website", label: "Link", url: "" }])
                  }
                  className="cursor-pointer text-xs font-bold link"
                >
                  + Add contact link
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3 border-t border-border-subtle pt-6">
            <h2 className="text-heading-3">Organization affiliations</h2>
            <p className="text-xs text-ink-muted">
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

          {/* A second save button, so members needn't scroll past the survey to save their profile. */}
          <button type="submit" disabled={busy || avatarUploading} className="btn">
            {busy ? "Saving..." : "Save profile & survey"}
          </button>

          <div className="space-y-4 border-t border-border-subtle pt-6">
            <h2 className="text-heading-3">Adult-Development Survey</h2>
            <p className="text-xs text-ink-muted">
              These categories were imported from a 2023 Network Mapping Survey – we haven&rsquo;t reviewed or
              updated them yet.
            </p>
            <SurveyFormFields questions={questions} answers={answers} errors={surveyErrors} />
          </div>

          <button type="submit" disabled={busy || avatarUploading} className="btn">
            {busy ? "Saving..." : "Save profile & survey"}
          </button>
        </Form>
      </section>

      <section className="border border-border-subtle panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-heading-2">Private mailing address</h2>
          <span className="tag tag-neutral">Not shown to other members</span>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          For 15 years, Lume has collected postal addresses… and used them once (mailing things to
          virtual gathering attendees in 2021). We’ve made this optional for now, and later we’ll either
          clarify it or remove it.
        </p>

        {addressSaved && (
          <p role="status" className="notice mt-4">
            Private mailing address saved.
          </p>
        )}
        {addressError && (
          <p role="alert" className="mt-4 field-error">
            {addressError}
          </p>
        )}

        <Form method="post" className="mt-5 space-y-4">
          <input type="hidden" name="intent" value="save_private_address" />
          <label className="block text-sm font-medium text-ink">
            Street address line 1
            <input
              name="addressLine1"
              maxLength={200}
              defaultValue={privateAddress.addressLine1}
              className="field mt-1"
            />
          </label>
          <label className="block text-sm font-medium text-ink">
            Street address line 2 (optional)
            <input
              name="addressLine2"
              maxLength={200}
              defaultValue={privateAddress.addressLine2}
              className="field mt-1"
            />
          </label>
          <div className="grid gap-4 md:grid-cols-4">
            <label className="block text-sm font-medium text-ink">
              City
              <input
                name="city"
                maxLength={120}
                defaultValue={privateAddress.city}
                className="field mt-1"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              State / Province
              <input
                name="stateRegion"
                maxLength={120}
                defaultValue={privateAddress.stateRegion}
                className="field mt-1"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Postal code
              <input
                name="postalCode"
                maxLength={40}
                defaultValue={privateAddress.postalCode}
                className="field mt-1"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Country
              <select
                name="addressCountryCode"
                defaultValue={privateAddress.countryCode}
                className="field mt-1 py-1.5 text-[14px]"
              >
                <option value="" />
                {countries.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="submit" disabled={busy} className="btn">
            {busy ? "Saving..." : "Save private mailing address"}
          </button>
        </Form>
      </section>
    </div>
  );
}
