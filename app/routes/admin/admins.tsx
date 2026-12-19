import { data, Form, redirect, useNavigation } from "react-router";

import { servicesContext } from "~/context";
import { parseAdminRoleForm, REMOVAL_REASON_MAX } from "~/lib/roles";
import { listActiveMembersAdminStatus, listRecentRoleChanges, setAdminRole } from "~/lib/roles.server";
import { requireAdmin } from "~/middleware/services.server";
import type { Route } from "./+types/admins";

export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Admins" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const sql = services.db();
  const [members, roleChanges] = await Promise.all([
    listActiveMembersAdminStatus(sql),
    listRecentRoleChanges(sql),
  ]);
  return { members, roleChanges, viewerId: services.viewer!.userId };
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

export default function AdminAdmins({ loaderData, actionData }: Route.ComponentProps) {
  const { members, roleChanges, viewerId } = loaderData;
  const busy = useNavigation().state === "submitting";
  const admins = members.filter((m) => m.isAdmin);
  const others = members.filter((m) => !m.isAdmin);
  const status = actionData && "status" in actionData ? actionData.status : null;
  const error = actionData && "error" in actionData ? actionData.error : null;

  return (
    <div className="space-y-8">
      <section className="bg-surface-alt p-6">
        <h1 className="text-heading-1">Admins</h1>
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
    </div>
  );
}
