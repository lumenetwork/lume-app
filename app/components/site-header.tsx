import { useId, useState } from "react";
import { Link, NavLink } from "react-router";

import { Logo } from "~/components/logo";

export const navLinks = [
  { to: "/about", label: "About" },
  { to: "/board-members", label: "Meet the board" },
  { to: "/apply-to-join", label: "Join us" },
  { to: "/contact", label: "Contact" },
] as const;

export type HeaderAccountState = "signed_out" | "signed_in" | "active";

function AccountLink({
  accountState,
  className = "",
  onClick,
}: {
  accountState: HeaderAccountState;
  className?: string;
  onClick?: () => void;
}) {
  const to =
    accountState === "active"
      ? "/dashboard"
      : accountState === "signed_in"
        ? "/welcome"
        : "/sign-in";
  const label =
    accountState === "active"
      ? "Dashboard"
      : accountState === "signed_in"
        ? "Account"
        : "Log in";

  return (
    <Link to={to} onClick={onClick} className={`btn btn-sm ${className}`}>
      {label}
    </Link>
  );
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  [
    "no-underline hover:no-underline hover:text-accent",
    isActive ? "text-accent xl:underline! xl:decoration-2 xl:underline-offset-[6px]" : "text-ink",
  ].join(" ");

/** The site's top bar: the logo, the main navigation and one action, on a hairline rule. */
export function SiteHeader({ accountState = "signed_out" }: { accountState?: HeaderAccountState }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 h-20 border-b border-border-subtle bg-surface">
      <div className="container-site flex h-full items-center gap-6">
        <Link to="/" onClick={closeMenu} aria-label="Lume Network home" className="shrink-0 py-3">
          <Logo height={24} />
        </Link>

        <nav
          id={menuId}
          aria-label="Main"
          className={[
            // Below 1200px the menu drops down over the page.
            "max-xl:fixed max-xl:inset-x-0 max-xl:top-20 max-xl:bottom-0 max-xl:bg-surface",
            menuOpen ? "" : "max-xl:hidden",
            "xl:ml-auto",
          ].join(" ")}
        >
          <ul className="max-xl:container-site max-xl:pt-4 xl:flex xl:items-center xl:gap-8">
            {navLinks.map(({ to, label }) => (
              <li
                key={to}
                className="border-b border-border-subtle py-4 text-heading-3 xl:border-0 xl:py-0 xl:text-sm xl:font-medium"
              >
                <NavLink to={to} onClick={closeMenu} className={navLinkClass}>
                  {label}
                </NavLink>
              </li>
            ))}
            <li className="py-6 min-[651px]:hidden">
              <AccountLink accountState={accountState} onClick={closeMenu} />
            </li>
          </ul>
        </nav>

        <AccountLink accountState={accountState} className="ml-auto max-[650px]:hidden xl:ml-0" />

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => setMenuOpen(!menuOpen)}
          className="flex size-11 cursor-pointer flex-col items-center justify-center gap-1.5 max-[650px]:ml-auto xl:hidden"
        >
          <span className="sr-only">Menu</span>
          {[0, 1, 2].map((bar) => (
            <span key={bar} aria-hidden className="block h-0.5 w-6 rounded-full bg-ink" />
          ))}
        </button>
      </div>
    </header>
  );
}
