import { Form, Link, NavLink, Outlet, useLocation, type ShouldRevalidateFunctionArgs } from "react-router";

import { Logo } from "~/components/logo";
import { servicesContext } from "~/context";
import { requireActiveMember } from "~/middleware/services.server";
import type { Route } from "./+types/layout";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const access = await services.access();
  return {
    email: services.viewer?.email ?? "",
    isAdmin: access.isAdmin,
  };
}

/**
 * The shell's data (email, Admin) can't change when only the query string does, so a link within
 * one page, such as the calendar's next month, loads only that page's data. A form post still
 * reloads it. Middleware still checks the session on every request.
 */
export function shouldRevalidate({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  if (!formMethod && currentUrl.pathname === nextUrl.pathname) return false;
  return defaultShouldRevalidate;
}

const navItems = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/directory", label: "Directory" },
  { to: "/network", label: "Network map" },
  { to: "/desires", label: "Desire Map" },
  // Event pages belong to the calendar, so it stays current on them too.
  { to: "/calendar", label: "Calendar", alsoCurrentUnder: "/events" },
  { to: "/invites", label: "Invite a peer" },
  { to: "/settings/profile", label: "My profile" },
  { to: "/settings/account", label: "My settings" },
] as const;

/** The members' app shell: the logo, the members' navigation and account actions on a hairline
 * rule, over pages on a white surface whose sections sit in `.panel` boxes. `design-system` gives every
 * page inside it the design system's type and components (app.css). */
export default function MembersLayout({ loaderData }: Route.ComponentProps) {
  const location = useLocation();
  return (
    <div className="design-system min-h-screen bg-surface">
      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-8 gap-y-5 px-6 pt-5 pb-4">
          <Link to="/dashboard" aria-label="Members' dashboard" className="shrink-0 py-1">
            <Logo height={24} />
          </Link>

          <div className="flex items-center gap-4 text-sm">
            {loaderData.isAdmin && (
              <Link to="/admin/dashboard" className="tag no-underline">
                Admin
              </Link>
            )}
            <Link to="/" className="font-medium text-ink no-underline hover:text-accent">
              Public website
            </Link>
            <Form method="post" action="/sign-out">
              <button type="submit" className="btn btn-secondary btn-sm">
                Sign out
              </button>
            </Form>
          </div>

          <nav aria-label="Members" className="w-full">
            <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium">
              {navItems.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) => {
                      const current =
                        isActive || ("alsoCurrentUnder" in item && location.pathname.startsWith(item.alsoCurrentUnder));
                      return `no-underline ${
                        current
                          ? "text-accent underline! decoration-2 underline-offset-[6px]"
                          : "text-ink hover:text-accent hover:no-underline"
                      }`;
                    }}
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <main className={`mx-auto px-6 py-10 ${location.pathname === "/desires" ? "max-w-[1400px]" : "max-w-[1000px]"}`}>
        <Outlet />
      </main>
    </div>
  );
}
