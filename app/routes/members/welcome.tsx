import { data, Form, redirect, useNavigation } from "react-router";

import { SurveyFormFields } from "~/components/survey-form";
import { countries } from "~/content/countries";
import { servicesContext } from "~/context";
import { parseWelcomeIntroForm, parseWelcomeProfileForm } from "~/lib/onboarding";
import { addOrganizationByName, getArchiveOrganizationSuggestion } from "~/lib/profiles.server";
import { parseSurveyAnswersFromFormData } from "~/lib/survey";
import {
  getProfileSurveyAnswers,
  listSurveyQuestions,
  saveProfileSurveyAnswers,
} from "~/lib/survey.server";
import { requireActiveMember } from "~/middleware/services.server";
import type { Route } from "./+types/welcome";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Welcome" }];
}

const VALID_STEPS = new Set(["profile", "introduction"]);

export async function loader({ params, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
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

  const [profile] = await services.db()<{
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
    where id = ${services.viewer!.userId}
    limit 1
  `;

  const [questions, answers, orgSuggestion] =
    step === "profile"
      ? await Promise.all([
          listSurveyQuestions(services.db(), { includeHidden: false }),
          getProfileSurveyAnswers(services.db(), services.viewer!.userId),
          getArchiveOrganizationSuggestion(services.db(), services.viewer!.userId),
        ])
      : [[], {}, null];

  return {
    step: step as "profile" | "introduction",
    // A claimed archive record prefilled the profile and introduction steps.
    returning: profile?.activationSource === "archive_claim",
    questions,
    answers,
    orgSuggestion,
    profile: profile ?? {
      firstName: "",
      lastName: "",
      location: "",
      countryCode: "US",
      timeZone: "UTC",
      shortBio: "",
      introduction: "",
    },
  };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const userId = services.viewer!.userId;
  const step = params.step;
  const form = await request.formData();

  if (step === "profile") {
    const sql = services.db();
    const questions = await listSurveyQuestions(sql, { includeHidden: false });
    const parsed = parseWelcomeProfileForm(form);
    const parsedSurvey = parseSurveyAnswersFromFormData(questions, form);
    // A returning member adds or leaves off the organization their old profile named; the
    // choice has no default, since adding it can create an organization every member sees.
    const orgSuggestion = await getArchiveOrganizationSuggestion(sql, userId);
    const orgChoice = String(form.get("archiveOrganization") ?? "");
    const orgError =
      orgSuggestion && orgChoice !== "add" && orgChoice !== "skip"
        ? "Choose whether to add this organization to your profile."
        : undefined;
    if (!parsed.ok || !parsedSurvey.ok || orgError) {
      return data(
        {
          errors: parsed.ok ? undefined : parsed.errors,
          fields: parsed.ok ? undefined : parsed.fields,
          surveyErrors: parsedSurvey.ok ? undefined : parsedSurvey.errors,
          orgError,
        },
        { status: 400 },
      );
    }
    const { firstName, lastName, location, countryCode, timeZone, shortBio } = parsed.value;
    const displayName = `${firstName} ${lastName}`.trim();
    await sql.begin(async (begun) => {
      const tx = begun as unknown as typeof sql;
      await tx`
        update public.profiles
        set first_name = ${firstName},
            last_name = ${lastName},
            display_name = ${displayName},
            location = ${location},
            country_code = ${countryCode},
            time_zone = ${timeZone},
            short_bio = ${shortBio},
            profile_completed_at = coalesce(profile_completed_at, now()),
            updated_at = now()
        where id = ${userId}
      `;
      await saveProfileSurveyAnswers(tx, userId, questions, parsedSurvey.answers);
      if (orgSuggestion && orgChoice === "add") {
        await addOrganizationByName(tx, userId, orgSuggestion);
      }
    });
    throw redirect("/welcome/introduction");
  }

  if (step === "introduction") {
    const parsed = parseWelcomeIntroForm(form);
    if (!parsed.ok) {
      return data({ introError: parsed.error, introduction: parsed.introduction }, { status: 400 });
    }
    await services.db()`
      update public.profiles
      set introduction = ${parsed.introduction},
          introduction_completed_at = coalesce(introduction_completed_at, now()),
          onboarding_completed_at = coalesce(onboarding_completed_at, now()),
          updated_at = now()
      where id = ${userId}
    `;
    throw redirect("/dashboard");
  }

  throw new Response("Not found", { status: 404 });
}

export default function WelcomeStep({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const { step, profile, returning } = loaderData;

  const stepIndex = step === "profile" ? 1 : 2;

  return (
    <div className="mx-auto max-w-2xl bg-surface-alt p-8">
      <p className="text-subhead text-accent">
        {returning ? "Welcome back to Lume" : "Welcome to Lume"} · Step {stepIndex} of 2
      </p>
      {returning && (
        <p className="mt-2 text-sm text-ink">
          We&rsquo;ve filled this in from your earlier membership. Update anything that&rsquo;s changed.
        </p>
      )}

      {step === "profile" && (
        <Form method="post" className="mt-4 space-y-5">
          <h1 className="text-heading-1">Introduce yourself</h1>
          <p className="text-sm text-ink-muted">
            Membership is complimentary for your first year during this relaunch. Share a few
            basics so fellow members can find and welcome you.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="w-first" className="field-label">
                First Name
              </label>
              <input
                id="w-first"
                name="firstName"
                required
                defaultValue={
                  (actionData && "fields" in actionData && actionData.fields?.firstName) ||
                  profile.firstName
                }
                className="field"
              />
            </div>
            <div>
              <label htmlFor="w-last" className="field-label">
                Last Name
              </label>
              <input
                id="w-last"
                name="lastName"
                required
                defaultValue={
                  (actionData && "fields" in actionData && actionData.fields?.lastName) ||
                  profile.lastName
                }
                className="field"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="w-loc" className="field-label">
                City or Region
              </label>
              <input
                id="w-loc"
                name="location"
                required
                placeholder="e.g., Toronto, Canada"
                defaultValue={
                  (actionData && "fields" in actionData && actionData.fields?.location) ||
                  profile.location ||
                  ""
                }
                className="field"
              />
            </div>
            <div>
              <label htmlFor="w-country" className="field-label">
                Country
              </label>
              <select
                id="w-country"
                name="countryCode"
                required
                defaultValue={
                  (actionData && "fields" in actionData && actionData.fields?.countryCode) ||
                  profile.countryCode ||
                  "US"
                }
                className="field py-1.5 text-[14px]"
              >
                {countries.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="w-tz" className="field-label">
              Time Zone
            </label>
            <input
              id="w-tz"
              name="timeZone"
              required
              defaultValue={
                (actionData && "fields" in actionData && actionData.fields?.timeZone) ||
                profile.timeZone ||
                "America/New_York"
              }
              className="field"
            />
          </div>

          <div>
            <label htmlFor="w-bio" className="field-label">
              Short Bio (optional, max 200 characters)
            </label>
            <input
              id="w-bio"
              name="shortBio"
              maxLength={200}
              defaultValue={
                (actionData && "fields" in actionData && actionData.fields?.shortBio) ||
                profile.shortBio ||
                ""
              }
              className="field"
            />
          </div>

          {loaderData.orgSuggestion && (
            <fieldset>
              <legend className="field-label">Organization</legend>
              <p className="text-sm text-ink">
                Your earlier profile listed <strong>{loaderData.orgSuggestion}</strong>. Add it to your
                profile&rsquo;s organizations?
              </p>
              {actionData && "orgError" in actionData && actionData.orgError && (
                <p role="alert" className="field-error mt-2">
                  {actionData.orgError}
                </p>
              )}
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

          {loaderData.questions.length > 0 && (
            <div className="space-y-4 border-t border-border-subtle pt-5">
              <h2 className="text-heading-3">
                Adult-Development Survey
              </h2>
              <SurveyFormFields
                questions={loaderData.questions}
                answers={loaderData.answers}
                errors={
                  actionData && "surveyErrors" in actionData ? actionData.surveyErrors : undefined
                }
              />
            </div>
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
          {actionData && "introError" in actionData && actionData.introError && (
            <p role="alert" className="field-error">
              {actionData.introError}
            </p>
          )}
          <textarea
            name="introduction"
            required
            defaultValue={
              (actionData && "introduction" in actionData && actionData.introduction) ||
              profile.introduction ||
              ""
            }
            placeholder="I'm exploring..."
            className="field h-32"
          />
          <button type="submit" disabled={busy} className="btn">
            {busy ? "Finishing..." : "Enter Lume Network"}
          </button>
        </Form>
      )}
    </div>
  );
}
