import type { APIRequestContext } from "@playwright/test";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";
import { localSupabase, signInWithLink } from "./local-supabase";

/**
 * Made-up people for one spec, in the local Supabase, with addresses no other spec or earlier run has.
 * Call `cleanUp` when the spec is done: it deletes them and what signing in, claiming and applying
 * leave behind. The spec deletes anything else it adds first.
 */
export function localAccounts() {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const admin = localSupabase();
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const addresses: string[] = [];
  const userIds: string[] = [];

  const address = (name: string) => {
    const email = `e2e-${name}-${unique}@example.org`;
    addresses.push(email);
    return email;
  };

  /** An account with no profile yet, as someone new has once they've confirmed their email. */
  async function addUser(email: string): Promise<string> {
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    userIds.push(data.user.id);
    return data.user.id;
  }

  /** An active member who has finished the welcome steps. */
  async function addMember(email: string, firstName: string, lastName: string): Promise<string> {
    const id = await addUser(email);
    await sql`
      insert into public.profiles (
        id, email, first_name, last_name, display_name, status,
        profile_completed_at, introduction_completed_at, onboarding_completed_at
      )
      values (${id}, ${email}, ${firstName}, ${lastName}, ${`${firstName} ${lastName}`}, 'active', now(), now(), now())
    `;
    return id;
  }

  async function cleanUp(): Promise<void> {
    await sql`delete from public.auth_events where email = any(${addresses}) or user_id = any(${userIds}::uuid[])`;
    await sql`delete from public.role_audit_log where profile_id = any(${userIds}::uuid[]) or actor_id = any(${userIds}::uuid[])`;
    await sql`delete from public.user_archive where email = any(${addresses})`;
    await sql`delete from public.application_drafts where email = any(${addresses})`;
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    await sql.end();
  }

  const signIn = (request: APIRequestContext, email: string) => signInWithLink(admin, request, email);

  return { sql, unique, address, addUser, addMember, signIn, cleanUp };
}
