import { RouterContextProvider } from "react-router";

import { type RequestServices, servicesContext, type ViewerAccess } from "~/context";
import type { Db } from "./db.server";
import type { PostmarkMessage } from "./postmark.server";
import { VISITOR_ACCESS } from "./auth.server";

export const ACTIVE_MEMBER: ViewerAccess = { ...VISITOR_ACCESS, status: "active", nextWelcomePath: "/dashboard" };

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
  context.set(servicesContext, {
    viewer: viewerId ? { userId: viewerId, email } : null,
    db: () => sql as Db,
    access: async () => access,
    sendEmail: async (message) => {
      sent.push(message);
      return { ok: true, simulated: true, messageId: "test" };
    },
    recordAuthEvent: async () => {},
    verifyTurnstile: async () => ({ ok: true }),
    settings: {
      googleSignInEnabled: false,
      turnstileSiteKey: null,
      emailFrom: "admin@example.org",
      contactEmail: "contact@example.org",
      postmarkWebhookAuth: null,
      postmarkConfigured: true,
    },
    ...services,
  } as RequestServices);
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
