import { data, Form, redirect, useNavigation } from "react-router";

import { deactivateAccount, isOnlyAdmin } from "~/lib/deactivation.server";
import { DEFAULT_EMAIL_CHOICES, EMAIL_CHOICES, readEmailChoices } from "~/lib/email-choices";
import { isChecked } from "~/lib/form-fields";
import { requireActiveMember, signedIn } from "~/middleware/guards.server";
import type { Route } from "./+types/settings-account";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – My Settings" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const { sql, viewerId, email } = signedIn(context);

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
    where profile_id = ${viewerId}
    limit 1
  `;

  const soleAdmin = await isOnlyAdmin(sql, viewerId);

  return {
    email: email ?? "",
    showInDirectory: prefs?.showInDirectory ?? true,
    allowDirectMessages: prefs?.allowDirectMessages ?? true,
    showActivity: prefs?.showActivity ?? true,
    emailChoices: prefs?.emailChoices ?? DEFAULT_EMAIL_CHOICES,
    soleAdmin,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { services, sql, viewerId } = signedIn(context);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "preferences");

  if (intent === "deactivate") {
    if (form.get("confirm") !== "DEACTIVATE") {
      return data(
        { deactivateError: "Type DEACTIVATE in the box to confirm." },
        { status: 400 },
      );
    }
    const result = await deactivateAccount(sql, { profileId: viewerId, by: viewerId });
    if (!result.ok) {
      return data({ deactivateError: result.problem }, { status: 400 });
    }
    if (services.supabase) {
      await services.supabase.auth.signOut({ scope: "local" });
    }
    throw redirect("/");
  }

  if (intent !== "preferences") return data({ error: "Unknown action." }, { status: 400 });

  const showInDirectory = isChecked(form, "showInDirectory");
  const allowDirectMessages = isChecked(form, "allowDirectMessages");
  const showActivity = isChecked(form, "showActivity");
  const emailChoices = readEmailChoices(form.getAll("emailChoice"));

  await sql`
    insert into public.member_preferences (
      profile_id, show_in_directory, allow_direct_messages, show_activity, email_choices, updated_at
    )
    values (
      ${viewerId}, ${showInDirectory}, ${allowDirectMessages}, ${showActivity}, ${emailChoices}::text[], now()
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
  const error = actionData && "error" in actionData ? actionData.error : null;
  const deactivateError =
    actionData && "deactivateError" in actionData ? actionData.deactivateError : null;
  const enabledSet = new Set(loaderData.emailChoices);

  return (
    <div className="space-y-8">
      <section className="panel p-6">
        <h1 className="text-heading-1">Account & email preferences</h1>
        <p className="mt-2 text-sm text-ink-muted">These should work, but are all subject to change!</p>

        {saved && (
          <p role="status" className="notice mt-4">
            Preferences saved.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 field-error">
            {error}
          </p>
        )}

        <Form method="post" className="mt-6 space-y-6">
          <input type="hidden" name="intent" value="preferences" />

          <p className="text-sm text-ink">
            Your email address: <strong className="font-semibold">{loaderData.email}</strong>{" "}
            <span className="text-ink-muted">(you can&rsquo;t edit this yet)</span>
          </p>

          <div className="space-y-3">
            <h2 className="text-heading-3">Visibility & messaging</h2>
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
            <h2 className="text-heading-3">Email notifications</h2>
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
                  <span className="block text-xs text-ink-muted">{choice.help}</span>
                </span>
              </label>
            ))}
          </div>

          <button type="submit" disabled={busy} className="btn">
            {busy ? "Saving..." : "Save preferences"}
          </button>
        </Form>
      </section>

      <section className="border-2 border-ink p-6">
        <h2 className="text-heading-3">Deactivate my account</h2>
        <p className="mt-2 text-sm text-ink">
          Deactivating closes your access and removes you from the Member Directory while preserving
          historical attribution. Only an Admin can reactivate your account later.
        </p>

        {loaderData.soleAdmin ? (
          <p className="mt-4 text-sm text-ink-muted">
            You are currently the only active Admin, so you cannot deactivate your account until
            another member is granted Admin status.
          </p>
        ) : (
          <Form method="post" className="mt-4 space-y-3">
            <input type="hidden" name="intent" value="deactivate" />
            {deactivateError && (
              <p role="alert" className="field-error">
                {deactivateError}
              </p>
            )}
            <label className="block text-sm font-medium text-ink">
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
              className="btn"
            >
              Deactivate my account
            </button>
          </Form>
        )}
      </section>
    </div>
  );
}
