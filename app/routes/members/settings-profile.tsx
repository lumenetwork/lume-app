import { useState } from "react";
import { data, Form, Link, useNavigation } from "react-router";

import { Avatar } from "~/components/avatar";
import { ContactLinksField } from "~/components/contact-links-field";
import { CountryOptions, FIELD_LABEL, SelectField, TextAreaField, TextField } from "~/components/form-fields";
import { FieldError, StatusMessage } from "~/components/messages";
import { OrgAffiliationPicker } from "~/components/org-affiliation-picker";
import { PhotoCropper } from "~/components/photo-cropper";
import { SurveyBuilder } from "~/components/survey-builder";
import { SurveyFormFields } from "~/components/survey-form";
import { TimeZoneField } from "~/components/time-zone-field";
import { IMAGE_TYPES, useImageUpload } from "~/components/use-image-upload";
import { readMultiline, readText } from "~/lib/form-fields";
import { notFound } from "~/lib/not-found";
import { createOrganization } from "~/lib/organizations.server";
import { pick } from "~/lib/pick";
import { parsePrivateAddressForm, parseProfileEditForm } from "~/lib/profile-form";
import { INTRODUCTION_MAX, SHORT_BIO_MAX } from "~/lib/profile-limits";
import { getOwnProfileEditorData, saveOwnPrivateAddress, saveOwnProfileEditorData } from "~/lib/profiles.server";
import { parseAdminSurveyMutation, parseSurveyAnswersFromFormData } from "~/lib/survey";
import { applyAdminSurveyMutation, listSurveyQuestions } from "~/lib/survey.server";
import { requireActiveMember, signedIn } from "~/middleware/guards.server";
import type { Route } from "./+types/settings-profile";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Profile & Survey" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { services, sql, viewerId } = signedIn(context);
  const access = await services.access();
  const url = new URL(request.url);
  const editSurveyMode = access.isAdmin && url.searchParams.get("editSurvey") === "1";

  const editor = await getOwnProfileEditorData(sql, viewerId, {
    includeHiddenSurvey: editSurveyMode,
  });
  if (!editor) throw notFound();

  return {
    ...editor,
    isAdmin: access.isAdmin,
    editSurveyMode,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { services, sql, viewerId } = signedIn(context);
  const access = await services.access();
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "save_profile");

  if (intent === "create_org") {
    const created = await createOrganization(sql, viewerId, {
      name: readText(form, "orgName"),
      websiteUrl: readText(form, "orgWebsite") || null,
      description: readMultiline(form, "orgDescription"),
      logoR2Key: readText(form, "orgLogoR2Key") || null,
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
    await saveOwnPrivateAddress(sql, viewerId, parsed.value);
    return { addressSaved: true };
  }

  if (intent !== "save_profile") return data({ error: "Unknown action." }, { status: 400 });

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

  await saveOwnProfileEditorData(sql, viewerId, parsedProfile.value, questions, parsedSurvey.answers);
  return { profileSaved: true };
}

export default function SettingsProfile({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const { profile, privateAddress, affiliations, organizations, questions, answers } = loaderData;

  const photo = useImageUpload(profile.avatarR2Key ?? "", "Could not upload photo.");
  const [cropFile, setCropFile] = useState<File | null>(null);

  const profileSaved = pick(actionData, "profileSaved");
  const addressSaved = pick(actionData, "addressSaved");
  const profileErrors = pick(actionData, "profileErrors");
  const surveyErrors = pick(actionData, "surveyErrors");
  const addressError = pick(actionData, "addressError");
  const adminSurveyStatus = pick(actionData, "adminSurveyStatus");
  const adminSurveyError = pick(actionData, "adminSurveyError");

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
        <SurveyBuilder
          questions={questions}
          statusMessage={adminSurveyStatus}
          errorMessage={adminSurveyError}
        />
      )}

      {cropFile && (
        <PhotoCropper
          file={cropFile}
          shape="circle"
          onDone={(cropped) => {
            setCropFile(null);
            if (cropped) void photo.upload(cropped);
          }}
        />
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

        <StatusMessage className="notice mt-4">{profileSaved && "Profile and survey responses saved."}</StatusMessage>

        <FieldError className="mt-4">{pick(actionData, "error")}</FieldError>

        <Form method="post" className="mt-6 space-y-8">
          <input type="hidden" name="intent" value="save_profile" />
          <input type="hidden" name="avatarR2Key" value={photo.key} />

          <div className="flex flex-wrap items-center gap-5">
            <Avatar
              photoKey={photo.key || null}
              initials={(profile.firstName[0] ?? "") + (profile.lastName[0] ?? "")}
              alt="Profile avatar preview"
              className="size-20 text-xl font-bold text-ink"
            />

            <div className="space-y-1.5 text-sm">
              <label className="block font-bold text-ink-muted">Profile photo (JPG/PNG/WebP, max 5 MB)</label>
              <div className="flex flex-wrap items-center gap-3">
                {/* The browser's own file control, hidden inside a button-styled label. It's cleared
                    once the cropper has the file, so its "No file chosen" would always show. */}
                <label className="btn btn-secondary btn-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
                  {photo.key ? "Change photo" : "Choose photo"}
                  <input
                    type="file"
                    accept={IMAGE_TYPES}
                    className="sr-only"
                    onChange={(e) => {
                      const selected = e.target.files?.[0];
                      if (selected) setCropFile(selected);
                      e.target.value = "";
                    }}
                  />
                </label>
                {photo.key && (
                  <button
                    type="button"
                    onClick={() => photo.setKey("")}
                    className="cursor-pointer text-xs text-ink-muted underline hover:text-ink"
                  >
                    Remove photo
                  </button>
                )}
              </div>
              {photo.uploading && <p className="text-xs text-ink-muted">Uploading photo…</p>}
              <FieldError>{photo.error ?? profileErrors?.avatarR2Key}</FieldError>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <TextField
              label="First Name *"
              name="firstName"
              required
              defaultValue={profile.firstName}
              error={profileErrors?.firstName}
            />
            <TextField
              label="Last Name *"
              name="lastName"
              required
              defaultValue={profile.lastName}
              error={profileErrors?.lastName}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <TextField
              label="City or Region *"
              name="location"
              required
              defaultValue={profile.location}
              placeholder="e.g., Boulder, Colorado"
              error={profileErrors?.location}
            />
            <SelectField
              label="Country *"
              name="countryCode"
              required
              defaultValue={profile.countryCode}
              className="text-[14px]"
              error={profileErrors?.countryCode}
            >
              <CountryOptions />
            </SelectField>
            <div>
              <label htmlFor="profile-time-zone" className={FIELD_LABEL}>
                Time Zone *
              </label>
              <TimeZoneField
                id="profile-time-zone"
                defaultValue={profile.timeZone}
                className="field mt-1"
                aria-invalid={profileErrors?.timeZone ? true : undefined}
                aria-describedby={profileErrors?.timeZone && "profile-time-zone-error"}
              />
              <FieldError id="profile-time-zone-error">{profileErrors?.timeZone}</FieldError>
            </div>
          </div>

          <TextField
            label="Short card bio (max 200 characters)"
            name="shortBio"
            maxLength={SHORT_BIO_MAX}
            defaultValue={profile.shortBio}
            placeholder="A brief headline shown on your Directory card"
            error={profileErrors?.shortBio}
          />

          <TextAreaField
            label="About / Introduction"
            name="introduction"
            maxLength={INTRODUCTION_MAX}
            defaultValue={profile.introduction}
            placeholder="What brings you to adult development and collaborative inquiry?"
            className="h-28"
            error={profileErrors?.introduction}
          />

          <div className="space-y-3 border-t border-border-subtle pt-6">
            <h2 className="text-heading-3">How to reach me</h2>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input type="checkbox" name="showEmail" defaultChecked={profile.showEmail} />
              <span>
                Show my email (<strong>{profile.email}</strong>) on my member profile
              </span>
            </label>

            <FieldError>{profileErrors?.contactLinks}</FieldError>

            <ContactLinksField initial={profile.contactLinks} />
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
          <button type="submit" disabled={busy || photo.uploading} className="btn">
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

          <button type="submit" disabled={busy || photo.uploading} className="btn">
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

        <StatusMessage className="notice mt-4">{addressSaved && "Private mailing address saved."}</StatusMessage>
        <FieldError className="mt-4">{addressError}</FieldError>

        <Form method="post" className="mt-5 space-y-4">
          <input type="hidden" name="intent" value="save_private_address" />
          <TextField
            label="Street address line 1"
            name="addressLine1"
            maxLength={200}
            defaultValue={privateAddress.addressLine1}
          />
          <TextField
            label="Street address line 2 (optional)"
            name="addressLine2"
            maxLength={200}
            defaultValue={privateAddress.addressLine2}
          />
          <div className="grid gap-4 md:grid-cols-4">
            <TextField label="City" name="city" maxLength={120} defaultValue={privateAddress.city} />
            <TextField
              label="State / Province"
              name="stateRegion"
              maxLength={120}
              defaultValue={privateAddress.stateRegion}
            />
            <TextField
              label="Postal code"
              name="postalCode"
              maxLength={40}
              defaultValue={privateAddress.postalCode}
            />
            <SelectField
              label="Country"
              name="addressCountryCode"
              defaultValue={privateAddress.countryCode}
              className="text-[14px]"
            >
              <option value="" />
              <CountryOptions />
            </SelectField>
          </div>
          <button type="submit" disabled={busy} className="btn">
            {busy ? "Saving..." : "Save private mailing address"}
          </button>
        </Form>
      </section>
    </div>
  );
}
