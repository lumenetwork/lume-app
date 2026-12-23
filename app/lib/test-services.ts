import { RouterContextProvider } from "react-router";

import { type RequestServices, servicesContext, type ViewerAccess } from "~/context";
import type { Db } from "./db.server";
import type { PostmarkMessage } from "./postmark.server";
import { VISITOR_ACCESS } from "./viewer-access.server";

export const ACTIVE_MEMBER: ViewerAccess = { ...VISITOR_ACCESS, status: "active", nextWelcomePath: "/dashboard" };

export const TEST_SETTINGS: RequestServices["settings"] = {
  googleSignInEnabled: false,
  turnstileSiteKey: null,
  emailFrom: "admin@example.org",
  contactEmail: "contact@example.org",
  postmarkWebhookAuth: null,
  postmarkConfigured: true,
};

/**
 * A route's context for tests that call its loader, action or middleware directly: signed out unless
 * `viewerId` is given, and recording the email it sends instead of sending it. `services` overrides
 * anything else the test needs.
 */
export function createTestContext({
  viewerId,
  email = "viewer@example.org",
  access = viewerId ? ACTIVE_MEMBER : VISITOR_ACCESS,
  sql,
  services = {},
}: {
  viewerId?: string;
  email?: string;
  access?: ViewerAccess;
  sql?: Db;
  services?: Partial<RequestServices>;
} = {}) {
  const sent: Omit<PostmarkMessage, "from">[] = [];
  const context = new RouterContextProvider();
  const missing = (name: string) => () => {
    throw new Error(`This test's context has no ${name}.`);
  };
  context.set(servicesContext, {
    supabase: null,
    viewer: viewerId ? { userId: viewerId, email } : null,
    db: sql ? () => sql : missing("sql"),
    access: async () => access,
    sendEmail: async (message) => {
      sent.push(message);
      return { ok: true, simulated: true, messageId: "test" };
    },
    recordAuthEvent: async () => {},
    verifyTurnstile: async () => ({ ok: true }),
    settings: TEST_SETTINGS,
    get media() {
      return missing("media")();
    },
    nonce: "",
    ...services,
  });
  return { context, sent };
}

/** What `run` threw or returned, for reading a redirect or an error response. */
export async function outcomeOf(run: () => unknown): Promise<unknown> {
  try {
    return await run();
  } catch (thrown) {
    return thrown;
  }
}

/** Calls a route's action with a posted form, and gives what it answered: its data with the status, or a redirect's address. */
export async function postTo(
  action: (args: never) => unknown,
  fields: Record<string, string> | FormData,
  { context, params = {}, url = "https://lumenetwork.org/" }: {
    context: RouterContextProvider;
    params?: Record<string, string>;
    url?: string;
  },
): Promise<{ status: number; data?: unknown; location?: string }> {
  const request = new Request(url, {
    method: "POST",
    body: fields instanceof FormData ? fields : new URLSearchParams(fields),
  });
  const outcome = await outcomeOf(() => action({ request, context, params } as never));
  if (outcome instanceof Error) throw outcome;
  if (outcome instanceof Response) {
    return { status: outcome.status, location: outcome.headers.get("Location") ?? undefined };
  }
  const withInit = outcome as { type?: string; data?: unknown; init?: ResponseInit | null };
  return withInit?.type === "DataWithResponseInit"
    ? { status: withInit.init?.status ?? 200, data: withInit.data }
    : { status: 200, data: outcome };
}
