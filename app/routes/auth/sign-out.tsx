import { redirect } from "react-router";

import { servicesContext } from "~/context";
import type { Route } from "./+types/sign-out";

/** Where a sign-out may send someone besides the home page, such as to try another email. */
const NEXT_PAGES = new Set(["/sign-in"]);

export async function action({ request, context }: Route.ActionArgs) {
  const supabase = context.get(servicesContext).supabase;
  if (supabase) {
    await supabase.auth.signOut({ scope: "local" });
  }
  const next = (await request.formData()).get("next");
  throw redirect(typeof next === "string" && NEXT_PAGES.has(next) ? next : "/");
}

export function loader() {
  throw redirect("/");
}
