import { Link } from "react-router";

import { navLinks } from "./site-header";

export function SiteFooter() {
  return (
    <footer className="container-site text-sm">
      <div className="flex flex-col items-center gap-4 py-9 text-center lg:flex-row-reverse lg:justify-between lg:gap-0">
        <nav aria-label="Footer">
          <ul className="flex flex-wrap justify-center gap-x-2.5 font-medium">
            {navLinks.map(({ to, label }) => (
              <li key={to}>
                <Link to={to} className="text-ink hover:text-brand hover:no-underline">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p>© {new Date().getFullYear()} Lume Network · EIN 39-2478032</p>
      </div>
    </footer>
  );
}
