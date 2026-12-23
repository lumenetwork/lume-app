import type { Db } from "~/lib/db.server";

/**
 * The name other members see for a member, in SQL: the display name, else first and last, else a
 * stand-in. The query calls `public.profiles` `p`.
 */
export function memberName(sql: Db) {
  return sql`coalesce(
    nullif(p.display_name, ''),
    nullif(btrim(p.first_name || ' ' || p.last_name), ''),
    'Lume member'
  )`;
}

/**
 * How Admins see an account, in SQL: the display name, else the email it signs in with. `profile` is
 * what the query calls `public.profiles`.
 */
export function accountName(sql: Db, profile = "p") {
  const p = sql(profile);
  return sql`coalesce(nullif(${p}.display_name, ''), ${p}.email)`;
}
