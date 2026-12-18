import { data, Form, Link, redirect, useNavigation } from "react-router";

import { servicesContext } from "~/context";
import { getAdminCounts } from "~/lib/applications.server";
import { listRecentContactSubmissions } from "~/lib/contact.server";
import { parseAdminRoleForm, REMOVAL_REASON_MAX } from "~/lib/roles";
import { listActiveMembersAdminStatus, listRecentRoleChanges, setAdminRole } from "~/lib/roles.server";
import { requireAdmin } from "~/middleware/services.server";
import type { Route } from "./+types/dashboard";

export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Admin" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const sql = services.db();
  const [counts, members, roleChanges, contacts] = await Promise.all([
    getAdminCounts(sql),
    listActiveMembersAdminStatus(sql),
    listRecentRoleChanges(sql),
    listRecentContactSubmissions(sql),
  ]);
  return { counts, members, roleChanges, contacts, viewerId: services.viewer!.userId };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const parsed = parseAdminRoleForm(await request.formData());
  if (!parsed.ok) return data({ error: parsed.error }, { status: 400 });

  const { profileId, admin, reason } = parsed.value;
  const result = await setAdminRole(services.db(), { profileId, admin, by: viewerId, reason });
  if (!result.ok) return data({ error: result.problem }, { status: 409 });

  // Without Admin, this page would 404.
  if (!admin && profileId === viewerId) throw redirect("/dashboard");
  return data({ status: admin ? "Admin granted." : "Admin removed." });
}

export default function AdminDashboard({ loaderData, actionData }: Route.ComponentProps) {
  const { counts, members, roleChanges, contacts, viewerId } = loaderData;
  const busy = useNavigation().state === "submitting";
  const admins = members.filter((m) => m.isAdmin);
  const others = members.filter((m) => !m.isAdmin);
  const status = actionData && "status" in actionData ? actionData.status : null;
  const error = actionData && "error" in actionData ? actionData.error : null;

  return (
    <div className="space-y-8">
      <section className="bg-surface-alt p-8">
        <h1 className="text-heading-1">Admin</h1>
        <p className="mt-2 text-ink">Review membership applications and keep an eye on who's joining.</p>
        <p className="mt-4">
          <Link to="/admin/sign-ins" draggable={false} className="btn btn-secondary btn-sm">
            Sign-in activity
          </Link>
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="bg-surface-alt p-6">
          <h2 className="text-heading-3">Applications waiting</h2>
          <p className="mt-2 text-heading-1">{counts.pendingApplications}</p>
          <p className="mt-4">
            <Link to="/admin/applications" draggable={false} className="btn">
              Review applications
            </Link>
          </p>
        </section>
        <section className="bg-surface-alt p-6">
          <h2 className="text-heading-3">Active members</h2>
          <p className="mt-2 text-heading-1">{counts.activeMembers}</p>
        </section>
        <section className="bg-surface-alt p-6">
          <h2 className="text-heading-3">Joined in the last 30 days</h2>
          <p className="mt-2 text-heading-1">{counts.joinedLast30Days}</p>
        </section>
      </div>

      <section className="bg-surface-alt p-6">
        <h2 className="text-heading-3">Admins</h2>
        <p className="mt-2 text-sm text-ink">
          Admins can review applications and grant or remove Admin. Lume always keeps at least one.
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

        <ul className="mt-4 divide-y divide-border-subtle">
          {admins.map((m) => (
            <li key={m.id} className="flex flex-wrap items-end justify-between gap-4 py-4">
              <div>
                <p className="font-medium text-ink">
                  {m.displayName}
                  {m.id === viewerId ? " (you)" : ""}
                </p>
                {m.displayName !== m.email && <p className="text-sm text-ink-muted">{m.email}</p>}
              </div>
              {admins.length > 1 ? (
                <Form method="post" className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="intent" value="remove_admin" />
                  <input type="hidden" name="profileId" value={m.id} />
                  <div>
                    <label htmlFor={`reason-${m.id}`} className="field-label">
                      Reason for removing
                    </label>
                    <input
                      id={`reason-${m.id}`}
                      name="reason"
                      required
                      maxLength={REMOVAL_REASON_MAX}
                      className="field py-1.5 text-[14px]"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="btn btn-secondary btn-sm">
                    {m.id === viewerId ? "Step down as Admin" : "Remove Admin"}
                  </button>
                </Form>
              ) : (
                <p className="text-sm text-ink-muted">Lume's only Admin</p>
              )}
            </li>
          ))}
        </ul>

        {others.length > 0 ? (
          <Form method="post" className="mt-6 flex flex-wrap items-end gap-3">
            <input type="hidden" name="intent" value="grant_admin" />
            <div>
              <label htmlFor="grant-admin" className="field-label">
                Make an active member an Admin
              </label>
              <select id="grant-admin" name="profileId" required className="field py-1.5 text-[14px]">
                <option value="">Choose a member</option>
                {others.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName === m.email ? m.email : `${m.displayName} (${m.email})`}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" disabled={busy} className="btn btn-sm">
              Make Admin
            </button>
          </Form>
        ) : (
          <p className="mt-6 text-sm text-ink-muted">Every active member is already an Admin.</p>
        )}
      </section>

      <section className="bg-surface-alt p-6">
        <h2 className="text-heading-3">Recent role changes</h2>
        {roleChanges.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">No roles have been granted or removed yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border-subtle">
            {roleChanges.map((c) => (
              <li key={c.id} className="py-3 text-sm">
                <p className="text-ink">
                  <span className="font-medium">{c.memberName ?? "A deleted account"}</span>{" "}
                  {c.action === "granted" ? "was granted" : "had"} {c.roleName}
                  {c.action === "removed" ? " removed" : ""}
                  {c.actorName ? ` by ${c.actorName}` : ""} on {c.date}
                </p>
                {c.reason && <p className="mt-1 text-ink-muted">{c.reason}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bg-surface-alt p-6">
        <h2 className="text-heading-3">Contact form messages</h2>
        <p className="mt-2 text-sm text-ink">
          The newest messages from the public Contact page. Each is also emailed to the team; one marked
          "Not emailed" reached only this list, so reply to it from here.
        </p>
        {contacts.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">No messages yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border-subtle">
            {contacts.map((c) => (
              <li key={c.id} className="space-y-2 py-4 text-sm">
                <p className="text-ink">
                  <span className="font-medium">{c.name}</span> ·{" "}
                  <a href={`mailto:${c.email}`} className="link">
                    {c.email}
                  </a>
                  {c.phone ? ` · ${c.phone}` : ""} · {c.date}{" "}
                  {!c.emailed && <span className="tag tag-highlight">Not emailed</span>}
                </p>
                <p className="whitespace-pre-line text-ink">{c.message}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
