import { Link } from "react-router";

import { Logo } from "./logo";
import { navLinks } from "./site-header";

/** Lume's policies, still hosted under its former name, Growth Edge Network. */
const policies = [
  { href: "https://growthedge.net/site/uploads/GEN-Privacy-Policy-2019.pdf", label: "Privacy policy" },
  { href: "https://growthedge.net/site/uploads/GEN-Cookies-Policy.pdf", label: "Cookies policy" },
] as const;

const footerLink = "text-ink no-underline hover:text-accent hover:underline";

/** The site's foot: the logo and strapline, the main navigation, and the policies. */
export function SiteFooter() {
  return (
    <footer className="mt-16 bg-surface-alt">
      <div className="container-site py-12">
        <div className="flex flex-col gap-8 border-b-4 border-border-strong pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <Logo height={32} />
            <p className="mt-3 text-sm text-ink-muted">Curiosity Loves Company</p>
          </div>
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-8 gap-y-2 text-sm font-medium">
              {navLinks.map(({ to, label }) => (
                <li key={to}>
                  <Link to={to} className={footerLink}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 pt-6 text-sm text-ink-muted">
          <p>© {new Date().getFullYear()} Lume Network</p>
          <ul className="flex flex-wrap gap-x-6">
            {policies.map(({ href, label }) => (
              <li key={href}>
                <a href={href} className={footerLink}>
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
