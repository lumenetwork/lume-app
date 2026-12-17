import { useId, useState } from "react";
import { Link, NavLink } from "react-router";

import logo from "~/assets/images/logo.png";
import homeIntro from "~/assets/images/home-intro.png";

export const navLinks = [
  { to: "/about", label: "About" },
  { to: "/board-members", label: "Meet the Board" },
  { to: "/apply-to-join", label: "Join Us" },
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
        : "Sign in";

  return (
    <Link to={to} onClick={onClick} draggable={false} className={`btn no-underline ${className}`}>
      {label}
    </Link>
  );
}

export function SiteHeader({ accountState = "signed_out" }: { accountState?: HeaderAccountState }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 h-[130px] bg-white px-6 md:px-12">
      <div className="relative mx-auto flex h-full max-w-[1366px] items-center xl:items-start">
        <Link to="/" onClick={closeMenu} className="shrink-0 xl:mt-3.5">
          <img src={logo} alt="Lume Network" width={305} height={102} className="w-[50vw] max-w-[305px]" />
        </Link>

        <nav
          id={menuId}
          aria-label="Main"
          className={[
            // Below 1200px the menu drops down over the page, on a faded copy of the homepage image.
            "max-xl:fixed max-xl:inset-x-0 max-xl:top-[130px] max-xl:bottom-0 max-xl:border-t max-xl:border-[#ccc] max-xl:bg-white max-xl:bg-contain max-xl:bg-position-[100%_25vh] max-xl:bg-no-repeat",
            "max-xl:bg-[image:linear-gradient(rgb(255_255_255/0.85),rgb(255_255_255/0.85)),var(--menu-image)]",
            menuOpen ? "" : "max-xl:hidden",
            "xl:mt-[60px] xl:ml-[45px]",
          ].join(" ")}
          style={{ "--menu-image": `url(${homeIntro})` } as React.CSSProperties}
        >
          <ul className="max-xl:px-6 md:max-xl:px-12 xl:flex">
            {navLinks.map(({ to, label }) => (
              <li
                key={to}
                className="border-b border-[#ccc] p-4 text-[21px] leading-none font-medium xl:mx-[25px] xl:border-0 xl:p-0 xl:text-lg xl:leading-normal"
              >
                <NavLink
                  to={to}
                  onClick={closeMenu}
                  className="text-brand no-underline hover:no-underline xl:text-ink xl:hover:text-brand"
                >
                  {label}
                </NavLink>
              </li>
            ))}
            <li className="border-b border-[#ccc] px-2.5 py-4 min-[651px]:hidden">
              <AccountLink accountState={accountState} onClick={closeMenu} />
            </li>
          </ul>
        </nav>

        <AccountLink
          accountState={accountState}
          className="absolute right-[100px] max-[650px]:hidden xl:right-0 xl:top-[51px]"
        />

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => setMenuOpen(!menuOpen)}
          className="absolute right-0 flex size-11 cursor-pointer flex-col items-center justify-center gap-1.5 xl:hidden"
        >
          <span className="sr-only">Menu</span>
          {[0, 1, 2].map((bar) => (
            <span key={bar} aria-hidden className="block h-1 w-9 rounded-full bg-brand" />
          ))}
        </button>
      </div>
    </header>
  );
}
