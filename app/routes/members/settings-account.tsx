import { data, Form, Link, redirect, useNavigation } from "react-router";

import { servicesContext } from "~/context";
import { deactivateAccount, isOnlyAdmin } from "~/lib/deactivation.server";
import { DEFAULT_EMAIL_CHOICES, EMAIL_CHOICES, readEmailChoices } from "~/lib/email-choices";
import { requireActiveMember } from "~/middleware/services.server";
import type { Route } from "./+types/settings-account";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Account Settings" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const userId = services.viewer!.userId;
  const sql = services.db();

  const [prefs] = await sql<{
    showInDirectory: boolean;
    allowDirectMessages: boolean;
    showActivity: boolean;
    emailChoices: string[];
  }[]>`
    select show_in_directory as "showInDirectory",
           allow_direct_messages as "allowDirectMessages",
           show_activity as "showActivity",
           email_choices as "emailChoices"
    from public.member_preferences
    where profile_id = ${userId}
    limit 1
  `;

  const soleAdmin = await isOnlyAdmin(sql, userId);

  return {
    email: services.viewer?.email ?? "",
    showInDirectory: prefs?.showInDirectory ?? true,
    allowDirectMessages: prefs?.allowDirectMessages ?? true,
    showActivity: prefs?.showActivity ?? true,
    emailChoices: prefs?.emailChoices ?? DEFAULT_EMAIL_CHOICES,
    soleAdmin,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const userId = services.viewer!.userId;
  const sql = services.db();
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "preferences");

  if (intent === "deactivate") {
    if (form.get("confirm") !== "DEACTIVATE") {
      return data(
        { deactivateError: "Type DEACTIVATE in the box to confirm." },
        { status: 400 },
      );
    }
    const result = await deactivateAccount(sql, { profileId: userId, by: userId });
    if (!result.ok) {
      return data({ deactivateError: result.problem }, { status: 400 });
    }
    if (services.supabase) {
      await services.supabase.auth.signOut({ scope: "local" });
    }
    throw redirect("/");
  }

  const showInDirectory = form.get("showInDirectory") === "on";
  const allowDirectMessages = form.get("allowDirectMessages") === "on";
  const showActivity = form.get("showActivity") === "on";
  const emailChoices = readEmailChoices(form.getAll("emailChoice"));

  await sql`
    insert into public.member_preferences (
      profile_id, show_in_directory, allow_direct_messages, show_activity, email_choices, updated_at
    )
    values (
      ${userId}, ${showInDirectory}, ${allowDirectMessages}, ${showActivity}, ${emailChoices}::text[], now()
    )
    on conflict (profile_id) do update
    set show_in_directory = excluded.show_in_directory,
        allow_direct_messages = excluded.allow_direct_messages,
        show_activity = excluded.show_activity,
        email_choices = excluded.email_choices,
        updated_at = now()
  `;

  return data({ saved: true });
}

export default function AccountSettings({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const saved = actionData && "saved" in actionData && actionData.saved;
  const deactivateError =
    actionData && "deactivateError" in actionData ? actionData.deactivateError : null;
  const enabledSet = new Set(loaderData.emailChoices);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3 border-b border-[#e3e3e3] pb-4 text-sm font-medium">
        <Link
          to="/settings/profile"
          className="rounded border border-[#ccc] px-3 py-1.5 text-ink no-underline hover:border-brand"
        >
          Profile &amp; Survey
        </Link>
        <span className="rounded bg-brand px-3 py-1.5 text-white">Privacy &amp; Account</span>
      </div>

      <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
        <h1 className="text-heading-1 font-medium text-brand-dark">Account & email preferences</h1>
        <p className="mt-2 text-sm text-muted">Signed in as {loaderData.email}</p>

        {saved && (
          <p role="status" className="mt-4 rounded bg-[#f2f8f1] px-4 py-2 text-sm text-brand-dark">
            Preferences saved.
          </p>
        )}

        <Form method="post" className="mt-6 space-y-6">
          <input type="hidden" name="intent" value="preferences" />

          <div className="space-y-3">
            <h2 className="text-heading-3 font-medium text-brand-dark">Visibility & messaging</h2>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                name="showInDirectory"
                defaultChecked={loaderData.showInDirectory}
              />
              <span>Show my profile in the Member Directory</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                name="allowDirectMessages"
                defaultChecked={loaderData.allowDirectMessages}
              />
              <span>Allow other active members to send me direct messages</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-ink">
              <input
                type="checkbox"
                name="showActivity"
                defaultChecked={loaderData.showActivity}
              />
              <span>Show my recent forum posts and shared resources on my profile</span>
            </label>
          </div>

          <div className="space-y-3">
            <h2 className="text-heading-3 font-medium text-brand-dark">Email notifications</h2>
            {EMAIL_CHOICES.map((choice) => (
              <label key={choice.key} className="flex items-start gap-2.5 text-sm text-ink">
                <input
                  type="checkbox"
                  name="emailChoice"
                  value={choice.key}
                  defaultChecked={enabledSet.has(choice.key)}
                  className="mt-1"
                />
                <span>
                  <strong>{choice.label}</strong>
                  <span className="block text-xs text-muted">{choice.help}</span>
                </span>
              </label>
            ))}
          </div>

          <button type="submit" disabled={busy} className="btn disabled:opacity-60">
            {busy ? "Saving..." : "Save preferences"}
          </button>
        </Form>
      </section>

      <section className="rounded-md border border-red-200 bg-white p-6">
        <h2 className="text-heading-3 font-medium text-red-800">Deactivate my account</h2>
        <p className="mt-2 text-sm text-ink">
          Deactivating closes your access and removes you from the Member Directory while preserving
          historical attribution. Only an Admin can reactivate your account later.
        </p>

        {loaderData.soleAdmin ? (
          <p className="mt-4 text-sm text-muted">
            You are currently the only active Admin, so you cannot deactivate your account until
            another member is granted Admin status.
          </p>
        ) : (
          <Form method="post" className="mt-4 space-y-3">
            <input type="hidden" name="intent" value="deactivate" />
            {deactivateError && (
              <p role="alert" className="text-sm text-red-700">
                {deactivateError}
              </p>
            )}
            <label className="block text-sm font-bold text-muted">
              Type <span className="font-mono">DEACTIVATE</span> to confirm
              <input
                name="confirm"
                required
                pattern="DEACTIVATE"
                placeholder="DEACTIVATE"
                className="field mt-1 max-w-xs"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="cursor-pointer rounded bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60"
            >
              Deactivate my account
            </button>
          </Form>
        )}
      </section>
    </div>
  );
}
