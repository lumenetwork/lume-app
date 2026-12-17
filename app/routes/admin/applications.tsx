import { data, Form, useNavigation } from "react-router";

import { servicesContext } from "~/context";
import { approvalEmail, parseReviewForm, REVIEW_NOTE_MAX } from "~/lib/applications";
import {
  listPendingApplications,
  listRecentlyReviewedApplications,
  reviewApplication,
} from "~/lib/applications.server";
import { requireAdmin } from "~/middleware/services.server";
import type { Route } from "./+types/applications";

export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Applications" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const sql = context.get(servicesContext).db();
  const [pending, reviewed] = await Promise.all([
    listPendingApplications(sql),
    listRecentlyReviewedApplications(sql),
  ]);
  return { pending, reviewed };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const parsed = parseReviewForm(await request.formData());
  if (!parsed.ok) return data({ error: parsed.error }, { status: 400 });

  const result = await reviewApplication(services.db(), {
    ...parsed.value,
    reviewerId: services.viewer!.userId,
  });
  if (!result.ok) return data({ error: result.problem }, { status: 409 });

  const { applicant } = result;
  if (result.decision === "declined") {
    return data({ status: `Declined ${applicant.displayName}'s application.` });
  }

  const email = approvalEmail(applicant, `${new URL(request.url).origin}/sign-in`);
  const sent = await services.sendEmail({
    to: applicant.email,
    subject: email.subject,
    textBody: email.textBody,
    stream: "outbound",
    tag: "application-approved",
  });
  return data(
    sent.ok
      ? { status: `Approved ${applicant.displayName}. We've emailed them to sign in.` }
      : {
          status: `Approved ${applicant.displayName}, but the welcome email didn't send. Let them know at ${applicant.email} that they can sign in.`,
        },
  );
}

export default function AdminApplications({ loaderData, actionData }: Route.ComponentProps) {
  const navigation = useNavigation();
  const busyId = navigation.state !== "idle" ? navigation.formData?.get("applicationId") : null;
  const status = actionData && "status" in actionData ? actionData.status : null;
  const error = actionData && "error" in actionData ? actionData.error : null;

  return (
    <div className="space-y-8">
      <section className="bg-surface-alt p-6">
        <h1 className="text-heading-1">Membership applications</h1>
        <p className="mt-2 text-sm text-ink">
          Approving someone activates their account straight away, with a complimentary first year,
          and emails them to sign in. Declining keeps them out of the members' app.
        </p>
        {status && (
          <p role="status" className="mt-4 border border-accent/40 p-4 text-sm text-ink">
            {status}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 field-error">
            {error}
          </p>
        )}
      </section>

      <section className="bg-surface-alt p-6">
        <h2 className="text-heading-3">Waiting for review ({loaderData.pending.length})</h2>
        {loaderData.pending.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">No applications are waiting.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border-subtle">
            {loaderData.pending.map((app) => (
              <li key={app.id} className="space-y-3 py-5">
                <div>
                  <p className="font-medium text-ink">{app.displayName}</p>
                  <p className="text-sm text-ink-muted">
                    {app.email} · {app.location}, {app.countryCode} · Applied {app.submittedAt}
                  </p>
                </div>
                <p className="text-sm whitespace-pre-line text-ink">{app.introduction}</p>
                {app.referralNote && (
                  <p className="text-sm text-ink">
                    <span className="font-medium">Referral:</span> {app.referralNote}
                  </p>
                )}
                <Form method="post" className="space-y-3">
                  <input type="hidden" name="applicationId" value={app.id} />
                  <div>
                    <label htmlFor={`note-${app.id}`} className="field-label">
                      Note for other admins (optional, not sent to the applicant)
                    </label>
                    <textarea
                      id={`note-${app.id}`}
                      name="note"
                      maxLength={REVIEW_NOTE_MAX}
                      className="field h-16"
                    />
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="submit"
                      name="decision"
                      value="approve"
                      disabled={busyId === app.id}
                      className="btn btn-sm"
                    >
                      Approve
                    </button>
                    <button
                      type="submit"
                      name="decision"
                      value="decline"
                      disabled={busyId === app.id}
                      className="btn btn-secondary btn-sm"
                    >
                      Decline
                    </button>
                  </div>
                </Form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {loaderData.reviewed.length > 0 && (
        <section className="bg-surface-alt p-6">
          <h2 className="text-heading-3">Recently reviewed</h2>
          <ul className="mt-4 divide-y divide-border-subtle">
            {loaderData.reviewed.map((app) => (
              <li key={app.id} className="py-3 text-sm">
                <p className="text-ink">
                  <span className="font-medium">{app.displayName}</span> ({app.email}):{" "}
                  <strong>{app.status}</strong>
                  {app.reviewedAt ? ` on ${app.reviewedAt}` : ""}
                  {app.reviewerName ? ` by ${app.reviewerName}` : ""}
                </p>
                {app.reviewNote && <p className="mt-1 text-ink-muted">{app.reviewNote}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
