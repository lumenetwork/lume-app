import { data, Form, redirect, useNavigation } from "react-router";

import { CountryOptions, Labelled } from "~/components/form-fields";
import { FieldError } from "~/components/messages";
import { TimeZoneField } from "~/components/time-zone-field";
import { readText } from "~/lib/form-fields";
import { parseWelcomeIntroForm, parseWelcomeProfileForm } from "~/lib/onboarding";
import { pick } from "~/lib/pick";
import { SHORT_BIO_MAX } from "~/lib/profile-limits";
import { addOrganizationByName, getArchiveOrganizationSuggestion } from "~/lib/profiles.server";
import { deleteSignUpDraft, getSignUpDraft } from "~/lib/sign-up-drafts.server";
import { requireActiveMember, signedIn } from "~/middleware/guards.server";
import type { Route } from "./+types/welcome";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Welcome" }];
}

const VALID_STEPS = new Set(["profile", "introduction"]);

export async function loader({ params, context }: Route.LoaderArgs) {
  const { services, sql, viewerId, email } = signedIn(context);
  const access = await services.access();
  const step = params.step;

  // The agreements step is gone; its address leads on to whatever is next.
  if (!step || step === "agreements") {
    throw redirect(access.nextWelcomePath);
  }
  if (!VALID_STEPS.has(step)) {
    throw new Response("Not found", { status: 404 });
  }
  if (access.nextWelcomePath === "/dashboard") {
    throw redirect("/dashboard");
  }

  const [profile] = await sql<{
    firstName: string;
    lastName: string;
    location: string | null;
    countryCode: string | null;
    timeZone: string | null;
    shortBio: string | null;
    introduction: string | null;
    activationSource: string | null;
  }[]>`
    select first_name as "firstName",
           last_name as "lastName",
           location,
           country_code as "countryCode",
           time_zone as "timeZone",
           short_bio as "shortBio",
           introduction,
           activation_source as "activationSource"
    from public.profiles
    where id = ${viewerId}
    limit 1
  `;

  const orgSuggestion =
    step === "profile" ? await getArchiveOrganizationSuggestion(sql, viewerId) : null;
  // A returning member who filled in /sign-up before we recognized them gets what they wrote
  // there, which is newer than their archive record.
  const draft = await getSignUpDraft(sql, email);

  const base = profile ?? {
    firstName: "",
    lastName: "",
    location: "",
    countryCode: "US",
    timeZone: "",
    shortBio: "",
    introduction: "",
  };

  return {
    step: step as "profile" | "introduction",
    // A claimed archive record prefilled the profile and introduction steps.
    returning: profile?.activationSource === "archive_claim",
    fromSignUp: Boolean(draft),
    orgSuggestion,
    profile: draft ? { ...base, ...draft } : base,
  };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const { sql, viewerId, email } = signedIn(context);
  const step = params.step;
  const form = await request.formData();

  if (step === "profile") {
    const parsed = parseWelcomeProfileForm(form);
    // A returning member adds or leaves off the organization their old profile named; the
    // choice has no default, since adding it can create an organization every member sees.
    const orgSuggestion = await getArchiveOrganizationSuggestion(sql, viewerId);
    const orgChoice = readText(form, "archiveOrganization");
    const orgError =
      orgSuggestion && orgChoice !== "add" && orgChoice !== "skip"
        ? "Choose whether to add this organization to your profile."
        : undefined;
    if (!parsed.ok || orgError) {
      return data(
        {
          errors: parsed.ok ? undefined : parsed.errors,
          fields: parsed.ok ? undefined : parsed.fields,
          orgError,
        },
        { status: 400 },
      );
    }
    const { firstName, lastName, location, countryCode, timeZone } = parsed.value;
    const displayName = `${firstName} ${lastName}`.trim();
    await sql.begin(async (tx) => {
      await tx`
        update public.profiles
        set first_name = ${firstName},
            last_name = ${lastName},
            display_name = ${displayName},
            location = ${location},
            country_code = ${countryCode},
            time_zone = ${timeZone},
            profile_completed_at = coalesce(profile_completed_at, now()),
            updated_at = now()
        where id = ${viewerId}
      `;
      if (orgSuggestion && orgChoice === "add") {
        await addOrganizationByName(tx, viewerId, orgSuggestion);
      }
    });
    throw redirect("/welcome/introduction");
  }

  if (step === "introduction") {
    const parsed = parseWelcomeIntroForm(form);
    if (!parsed.ok) {
      return data(
        { introError: parsed.error, shortBio: parsed.shortBio, introduction: parsed.introduction },
        { status: 400 },
      );
    }
    await sql.begin(async (tx) => {
      await tx`
        update public.profiles
        set short_bio = ${parsed.shortBio},
            introduction = ${parsed.introduction},
            introduction_completed_at = coalesce(introduction_completed_at, now()),
            onboarding_completed_at = coalesce(onboarding_completed_at, now()),
            updated_at = now()
        where id = ${viewerId}
      `;
      // The sign-up draft has done its job of prefilling these steps.
      await deleteSignUpDraft(tx, email);
    });
    throw redirect("/dashboard");
  }

  throw new Response("Not found", { status: 404 });
}

export default function WelcomeStep({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const { step, profile, returning, fromSignUp } = loaderData;

  // A refused form shows again as it was sent.
  const values = { ...profile, ...pick(actionData, "fields") };
  const errors = pick(actionData, "errors");
  const stepIndex = step === "profile" ? 1 : 2;

  return (
    <div className="mx-auto max-w-2xl panel p-8">
      <p className="text-subhead text-accent">
        {returning ? "Welcome back to Lume" : "Welcome to Lume"} · Step {stepIndex} of 2
      </p>
      {returning && (
        <p className="mt-2 text-sm text-ink">
          {fromSignUp
            ? "We’ve filled this in from what you wrote on the Join page and your earlier membership."
            : "We’ve filled this in from your earlier membership."}{" "}
          Update anything that&rsquo;s changed.
        </p>
      )}

      {step === "profile" && (
        <Form method="post" className="mt-4 space-y-5">
          <h1 className="text-heading-1">Your profile</h1>
          <p className="text-sm text-ink-muted">
            Membership is complimentary for your first year during this relaunch. Share a few
            basics so fellow members can find and welcome you.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <Labelled label="First Name" error={errors?.firstName}>
              {(control) => (
                <input {...control} name="firstName" required defaultValue={values.firstName} className="field" />
              )}
            </Labelled>
            <Labelled label="Last Name" error={errors?.lastName}>
              {(control) => (
                <input {...control} name="lastName" required defaultValue={values.lastName} className="field" />
              )}
            </Labelled>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Labelled label="City or Region" error={errors?.location}>
              {(control) => (
                <input
                  {...control}
                  name="location"
                  required
                  placeholder="e.g., Toronto, Canada"
                  defaultValue={values.location ?? ""}
                  className="field"
                />
              )}
            </Labelled>
            <Labelled label="Country" error={errors?.countryCode}>
              {(control) => (
                <select
                  {...control}
                  name="countryCode"
                  required
                  defaultValue={values.countryCode || "US"}
                  className="field py-1.5 text-[14px]"
                >
                  <CountryOptions />
                </select>
              )}
            </Labelled>
          </div>

          <Labelled label="Time Zone" error={errors?.timeZone}>
            {(control) => <TimeZoneField {...control} defaultValue={values.timeZone ?? ""} className="field" />}
          </Labelled>

          {loaderData.orgSuggestion && (
            <fieldset>
              <legend className="field-label">Organization</legend>
              <p className="text-sm text-ink">
                Your earlier profile listed <strong>{loaderData.orgSuggestion}</strong>. Add it to your
                profile&rsquo;s organizations?
              </p>
              <FieldError className="mt-2">{pick(actionData, "orgError")}</FieldError>
              <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink">
                <label className="flex items-center gap-2">
                  <input type="radio" name="archiveOrganization" value="add" required />
                  Add it
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="archiveOrganization" value="skip" />
                  Leave it off
                </label>
              </div>
            </fieldset>
          )}

          <button type="submit" disabled={busy} className="btn">
            {busy ? "Saving..." : "Continue"}
          </button>
        </Form>
      )}

      {step === "introduction" && (
        <Form method="post" className="mt-4 space-y-5">
          <h1 className="text-heading-1">Share your introduction</h1>
          <p className="text-sm text-ink-muted">
            Tell us what draws you to adult development—and include something about yourself that
            might surprise us or make us smile.
          </p>
          <FieldError>{pick(actionData, "introError")}</FieldError>
          <Labelled label="Introduction">
            {(control) => (
              <textarea
                {...control}
                name="introduction"
                required
                defaultValue={pick(actionData, "introduction") ?? profile.introduction ?? ""}
                placeholder="I'm exploring..."
                className="field h-32"
              />
            )}
          </Labelled>
          <Labelled label="Short Bio (optional, max 200 characters)">
            {(control) => (
              <input
                {...control}
                name="shortBio"
                maxLength={SHORT_BIO_MAX}
                defaultValue={pick(actionData, "shortBio") ?? profile.shortBio ?? ""}
                className="field"
              />
            )}
          </Labelled>
          <button type="submit" disabled={busy} className="btn">
            {busy ? "Finishing..." : "Enter Lume Network"}
          </button>
        </Form>
      )}
    </div>
  );
}
