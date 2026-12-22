import { execSync } from "node:child_process";

import type { APIRequestContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** The local Supabase's address and secret key; it refuses any other. */
export function localSupabaseStatus(): { API_URL: string; SECRET_KEY: string } {
  // A fixed command, run through the shell so Windows finds npx.cmd.
  const status = JSON.parse(
    execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }),
  ) as { API_URL: string; SECRET_KEY: string };
  const host = new URL(status.API_URL).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing: Supabase at ${host}, not this computer.`);
  return status;
}

/** An admin client for the local Supabase. */
export function localSupabase(): SupabaseClient {
  const status = localSupabaseStatus();
  return createClient(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false } });
}

/** Signs `address` in through the app's callback, with a token the admin API makes. */
export async function signInWithLink(admin: SupabaseClient, request: APIRequestContext, address: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: address });
  if (error) throw error;
  return request.post("/auth/callback", {
    form: { token_hash: data.properties.hashed_token, type: "email" },
    maxRedirects: 0,
  });
}
