import { Form, Link, NavLink, Outlet, useLocation } from "react-router";

import logo from "~/assets/images/logo.png";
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

export default function MembersLayout({ loaderData }: Route.ComponentProps) {
  const location = useLocation();
  return (
    <div className="min-h-screen bg-[#f9faf8]">
      <header className="border-b border-[#e3e3e3] bg-white px-6 py-4">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link to="/dashboard" className="shrink-0">
              <img src={logo} alt="Lume Network" width={150} height={50} className="h-10 w-auto" />
            </Link>
            <nav aria-label="Members" className="flex flex-wrap items-center gap-5 text-[15px] font-medium">
              <NavLink
                to="/dashboard"
                className={({ isActive }) =>
                  `no-underline ${isActive ? "text-brand" : "text-ink hover:text-brand"}`
                }
              >
                Dashboard
              </NavLink>
              <NavLink
                to="/directory"
                className={({ isActive }) =>
                  `no-underline ${isActive ? "text-brand" : "text-ink hover:text-brand"}`
                }
              >
                Directory
              </NavLink>
              <NavLink
                to="/network"
                className={({ isActive }) =>
                  `no-underline ${isActive ? "text-brand" : "text-ink hover:text-brand"}`
                }
              >
                Network Map
              </NavLink>
              <NavLink
                to="/desires"
                className={({ isActive }) =>
                  `no-underline ${isActive ? "text-brand" : "text-ink hover:text-brand"}`
                }
              >
                Desire Wall
              </NavLink>
              <NavLink
                to="/calendar"
                className={({ isActive }) =>
                  `no-underline ${isActive || location.pathname.startsWith("/events") ? "text-brand" : "text-ink hover:text-brand"}`
                }
              >
                Calendar
              </NavLink>
              <NavLink
                to="/invites"
                className={({ isActive }) =>
                  `no-underline ${isActive ? "text-brand" : "text-ink hover:text-brand"}`
                }
              >
                Invite a Peer
              </NavLink>
              <NavLink
                to="/settings/profile"
                className={({ isActive }) =>
                  `no-underline ${isActive ? "text-brand" : "text-ink hover:text-brand"}`
                }
              >
                My Profile
              </NavLink>
              <NavLink
                to="/settings/account"
                className={({ isActive }) =>
                  `no-underline ${isActive ? "text-brand" : "text-ink hover:text-brand"}`
                }
              >
                Account Settings
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-4 text-sm">
            {loaderData.isAdmin && (
              <span className="rounded bg-brand/15 px-2 py-0.5 font-medium text-brand-dark">
                Admin
              </span>
            )}
            <Link to="/" className="text-muted no-underline hover:text-brand">
              Public Website
            </Link>
            <Form method="post" action="/sign-out">
              <button
                type="submit"
                className="cursor-pointer rounded border border-[#ccc] px-3 py-1.5 text-ink hover:border-brand"
              >
                Sign out
              </button>
            </Form>
          </div>
        </div>
      </header>

      <main className={`mx-auto px-6 py-10 ${location.pathname === "/desires" ? "max-w-[1400px]" : "max-w-[1000px]"}`}>
        <Outlet />
      </main>
    </div>
  );
}
