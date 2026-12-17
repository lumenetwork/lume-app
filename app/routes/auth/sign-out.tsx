import { redirect } from "react-router";

import { servicesContext } from "~/context";
import type { Route } from "./+types/sign-out";

export async function action({ context }: Route.ActionArgs) {
  const supabase = context.get(servicesContext).supabase;
  if (supabase) {
    await supabase.auth.signOut({ scope: "local" });
  }
  throw redirect("/");
}

export function loader() {
  throw redirect("/");
}
