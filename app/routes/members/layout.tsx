import { Form, Link, NavLink, Outlet, useLocation, type ShouldRevalidateFunctionArgs } from "react-router";

import { Logo } from "~/components/logo";
import { servicesContext } from "~/context";
import { mediaUrl } from "~/lib/media";
import { requireActiveMember } from "~/middleware/services.server";
import type { Route } from "./+types/layout";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const [access, [profile]] = await Promise.all([
    services.access(),
    services.db()<{ avatarR2Key: string | null; firstName: string; lastName: string }[]>`
      select avatar_r2_key as "avatarR2Key", first_name as "firstName", last_name as "lastName"
      from public.profiles
      where id = ${services.viewer!.userId}
    `,
  ]);
  return {
    email: services.viewer?.email ?? "",
    isAdmin: access.isAdmin,
    avatarSrc: profile?.avatarR2Key ? mediaUrl(profile.avatarR2Key) : null,
    initials: (profile?.firstName[0] ?? "") + (profile?.lastName[0] ?? ""),
  };
}

/**
 * The shell's data (email, Admin, the member's photo) can't change when only the query string does, so a link within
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
  // Event pages belong to the calendar, so it stays current on them too.
  { to: "/calendar", label: "Calendar", alsoCurrentUnder: "/events" },
  // The Network Map and the Desire Map, switched between by tabs on each.
  { to: "/network", label: "Maps", alsoCurrentUnder: "/desires" },
  { to: "/invites", label: "Invite" },
] as const;

const MAP_PATHS = ["/network", "/desires"];

/** A round link in the header's account actions, ringed in the accent colour on its own page. */
const accountLinkClass = ({ isActive }: { isActive: boolean }) =>
  `grid size-9 shrink-0 place-items-center overflow-hidden rounded-full border no-underline hover:border-accent hover:text-accent ${
    isActive ? "border-accent text-accent ring-2 ring-accent ring-offset-2" : "border-border-subtle text-ink"
  }`;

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
            <NavLink to="/settings/profile" aria-label="My profile" title="My profile" className={accountLinkClass}>
              {loaderData.avatarSrc ? (
                <img src={loaderData.avatarSrc} alt="" className="size-full object-cover" />
              ) : (
                <span aria-hidden className="grid size-full place-items-center bg-accent/15 text-xs font-bold text-ink">
                  {loaderData.initials}
                </span>
              )}
            </NavLink>
            <NavLink to="/settings/account" aria-label="My settings" title="My settings" className={accountLinkClass}>
              <GearIcon />
            </NavLink>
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

      {/* The maps get a wider page, the same on both so their tabs don't move. */}
      <main className={`mx-auto px-6 py-10 ${MAP_PATHS.includes(location.pathname) ? "max-w-[1400px]" : "max-w-[1000px]"}`}>
        <Outlet />
      </main>
    </div>
  );
}

/** A settings gear, drawn in the current text colour. */
function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[18px] fill-none stroke-current" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}
