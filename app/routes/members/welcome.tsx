import { data, Form, redirect, useNavigation } from "react-router";

import { SurveyFormFields } from "~/components/survey-form";
import { countries } from "~/content/countries";
import { servicesContext } from "~/context";
import { parseWelcomeIntroForm, parseWelcomeProfileForm } from "~/lib/onboarding";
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

const VALID_STEPS = new Set(["agreements", "profile", "introduction"]);

export async function loader({ params, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const access = await services.access();
  const step = params.step;

  if (!step) {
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

  const [questions, answers] =
    step === "profile"
      ? await Promise.all([
          listSurveyQuestions(services.db(), { includeHidden: false }),
          getProfileSurveyAnswers(services.db(), services.viewer!.userId),
        ])
      : [[], {}];

  return {
    step: step as "agreements" | "profile" | "introduction",
    // A claimed archive record prefilled the profile and introduction steps.
    returning: profile?.activationSource === "archive_claim",
    questions,
    answers,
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

  if (step === "agreements") {
    if (form.get("agreed") !== "on") {
      return data({ error: "Please accept the community ethos to continue." }, { status: 400 });
    }
    await services.db()`
      update public.profiles
      set agreements_accepted_at = coalesce(agreements_accepted_at, now()),
          updated_at = now()
      where id = ${userId}
    `;
    throw redirect("/welcome/profile");
  }

  if (step === "profile") {
    const sql = services.db();
    const questions = await listSurveyQuestions(sql, { includeHidden: false });
    const parsed = parseWelcomeProfileForm(form);
    const parsedSurvey = parseSurveyAnswersFromFormData(questions, form);
    if (!parsed.ok || !parsedSurvey.ok) {
      return data(
        {
          errors: parsed.ok ? undefined : parsed.errors,
          fields: parsed.ok ? undefined : parsed.fields,
          surveyErrors: parsedSurvey.ok ? undefined : parsedSurvey.errors,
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

  const stepIndex = step === "agreements" ? 1 : step === "profile" ? 2 : 3;

  return (
    <div className="mx-auto max-w-2xl bg-surface-alt p-8">
      <p className="text-subhead text-accent">
        {returning ? "Welcome back to Lume" : "Welcome to Lume"} · Step {stepIndex} of 3
      </p>
      {returning && step !== "agreements" && (
        <p className="mt-2 text-sm text-ink">
          We&rsquo;ve filled this in from your earlier membership. Update anything that&rsquo;s changed.
        </p>
      )}

      {step === "agreements" && (
        <Form method="post" className="mt-4 space-y-5">
          <h1 className="text-heading-1">Our shared inquiry ethos</h1>
          <div className="space-y-3 text-ink">
            <p>
              Lume is a community of peers who hold expertise lightly, connect with open minds, and
              support one another on our growing edges in adult development.
            </p>
            <p>
              We value curiosity, inquiry, and respect, alongside a shared commitment to keeping
              Lume a welcoming and safe environment for personal growth and practice.
            </p>
          </div>
          {actionData && "error" in actionData && actionData.error && (
            <p role="alert" className="field-error">
              {actionData.error}
            </p>
          )}
          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input type="checkbox" name="agreed" required className="mt-1" />
            <span>I agree to uphold Lume Network’s community ethos and participation agreements.</span>
          </label>
          <button type="submit" disabled={busy} className="btn">
            {busy ? "Saving..." : "Continue"}
          </button>
        </Form>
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
