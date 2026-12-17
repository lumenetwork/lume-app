import { createContext } from "react-router";

import type { RecordAuthEvent } from "~/lib/auth-events.server";
import type { Db } from "~/lib/db.server";
import type { MediaAccessPrincipal } from "~/lib/media";
import type { PostmarkMessage, SendEmailResult } from "~/lib/postmark.server";
import type { SupabaseClient } from "~/lib/supabase.server";
import type { ProtectBucket, TurnstileCheckResult } from "~/lib/turnstile.server";

/** The signed-in Supabase user, or null for an unauthenticated visitor. */
export type Viewer = { userId: string; email: string | null } | null;

export type ViewerAccess = MediaAccessPrincipal & {
  hasUnclaimedArchive: boolean;
  nextWelcomePath: string;
};

export type RequestServices = {
  supabase: SupabaseClient | null;
  viewer: Viewer;
  /** Opens the request's Postgres connection through Hyperdrive on first use. */
  db: () => Db;
  /** The viewer's current membership and Circle access, resolved once per request. */
  access: () => Promise<ViewerAccess>;
  /** R2 bucket holding uploaded files served at `/media/<key>`. */
  media: R2Bucket;
  /** Verifies Turnstile and rate limits for public form or auth POSTs. */
  verifyTurnstile: (token: unknown, bucket?: ProtectBucket) => Promise<TurnstileCheckResult>;
  /** Records a sign-in or claim attempt in `auth_events`. Never throws. */
  recordAuthEvent: RecordAuthEvent;
  /** Sends an email via Postmark on an explicit stream (or local outbox when unkeyed). */
  sendEmail: (message: Omit<PostmarkMessage, "from"> & { from?: string }) => Promise<SendEmailResult>;
  settings: {
    googleSignInEnabled: boolean;
    turnstileSiteKey: string | null;
    emailFrom: string;
    contactEmail: string;
    postmarkWebhookAuth: string | null;
    postmarkConfigured: boolean;
  };
  /** Per-response CSP nonce applied to inline scripts (`app/entry.server.tsx`). */
  nonce: string;
};

export const servicesContext = createContext<RequestServices>();
