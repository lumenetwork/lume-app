import { Link } from "react-router";

import { navLinks } from "./site-header";

/** Lume's policies, still hosted under its former name, Growth Edge Network. */
const policies = [
  { href: "https://growthedge.net/site/uploads/GEN-Privacy-Policy-2019.pdf", label: "Privacy Policy" },
  { href: "https://growthedge.net/site/uploads/GEN-Cookies-Policy.pdf", label: "Cookies Policy" },
] as const;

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
        <div className="flex flex-wrap justify-center gap-x-4">
          <p>© {new Date().getFullYear()} Lume Network</p>
          <ul className="flex gap-x-1">
            {policies.map(({ href, label }) => (
              <li key={href}>
                <a href={href} className="text-ink hover:text-brand hover:no-underline">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
