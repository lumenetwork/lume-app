import type { FullConfig } from "@playwright/test";

import { assertLocalSupabase } from "../supabase/local";
import { localSupabaseStatus } from "./local-supabase";

/**
 * Runs once before the suite, with the app already serving. No test runs unless that app uses
 * lume-app's local Supabase: a server left on the port could be another project's, or a build that
 * reaches the live site's accounts and email.
 */
export default async function globalSetup(config: FullConfig) {
  const response = await fetch(new URL("/sign-in", config.projects[0]!.use.baseURL));
  assertLocalSupabase(response.headers.get("Content-Security-Policy"), localSupabaseStatus().API_URL);
}
