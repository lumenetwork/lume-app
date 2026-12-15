import { data, Form, useNavigation } from "react-router";

import { servicesContext } from "~/context";
import { parseCreateInviteForm } from "~/lib/invites";
import { createInvite, listInvitesForCreator, revokeInvite } from "~/lib/invites.server";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/invites";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Invites" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const invites = await listInvitesForCreator(services.db(), services.viewer!.userId);
  const origin = new URL(request.url).origin;
  return { invites, origin };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const userId = services.viewer!.userId;
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "create");

  if (intent === "revoke") {
    const inviteId = String(form.get("inviteId") ?? "");
    if (inviteId) {
      await revokeInvite(services.db(), { inviteId, creatorId: userId });
    }
    return data({ ok: true });
  }

  const parsed = parseCreateInviteForm(form);
  if (!parsed.ok) {
    return data({ error: parsed.error }, { status: 400 });
  }

  const created = await createInvite(services.db(), {
    createdBy: userId,
    note: parsed.value.note,
    inviterStrength: parsed.value.inviterStrength,
  });
  if (!created.ok) {
    return data({ error: created.error }, { status: 400 });
  }
  return data({ createdCode: created.code });
}

export default function MemberInvites({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const createdCode = actionData && "createdCode" in actionData ? actionData.createdCode : null;
  const error = actionData && "error" in actionData ? actionData.error : null;

  return (
    <div className="space-y-8">
      <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
        <h1 className="text-heading-1 font-medium text-brand-dark">Invite a peer to Lume</h1>
        <p className="mt-2 text-sm text-ink">
          Share a single-use invitation link. Anyone joining with your link activates immediately
          and sees your welcome note.
        </p>

        {createdCode && (
          <div role="status" className="mt-4 rounded-md border border-brand/40 bg-[#f7faf6] p-4">
            <p className="text-sm font-medium text-brand-dark">Invitation created:</p>
            <p className="mt-1 font-mono text-sm break-all">
              {loaderData.origin}/join?invite={createdCode}
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}

        <Form method="post" className="mt-5 space-y-4">
          <input type="hidden" name="intent" value="create" />
          <div>
            <label htmlFor="invite-note" className="mb-1 block text-sm font-bold text-muted">
              Personal note for your invitee
            </label>
            <textarea
              id="invite-note"
              name="note"
              required
              placeholder="Why I think you'd enjoy Lume Network..."
              className="field h-24"
            />
          </div>
          <div>
            <label htmlFor="invite-strength" className="mb-1 block text-sm font-bold text-muted">
              How well do you know them? (optional seed for your Network Map connection)
            </label>
            <select id="invite-strength" name="inviterStrength" className="field py-1.5 text-[14px]">
              <option value="">Don't pre-fill connection</option>
              <option value="1">1 — Met once or twice</option>
              <option value="2">2 — Connect a few times a year</option>
              <option value="3">3 — Collaborate or talk monthly</option>
              <option value="4">4 — Close ongoing peer / collaborator</option>
            </select>
          </div>
          <button type="submit" disabled={busy} className="btn disabled:opacity-60">
            {busy ? "Creating..." : "Create invite link"}
          </button>
        </Form>
      </section>

      <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
        <h2 className="text-heading-3 font-medium text-brand-dark">Your invitations</h2>
        {loaderData.invites.length === 0 ? (
          <p className="mt-3 text-sm text-muted">You haven’t created any invitations yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-[#eee]">
            {loaderData.invites.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-mono text-sm font-medium text-ink">
                    {loaderData.origin}/join?invite={inv.code}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    Status: <strong>{inv.status}</strong>
                    {inv.redeemedByName ? ` · Claimed by ${inv.redeemedByName}` : ""}
                  </p>
                </div>
                {inv.status === "active" && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="revoke" />
                    <input type="hidden" name="inviteId" value={inv.id} />
                    <button
                      type="submit"
                      className="cursor-pointer rounded border border-[#ccc] px-3 py-1 text-sm text-muted hover:border-red-500 hover:text-red-700"
                    >
                      Revoke
                    </button>
                  </Form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
