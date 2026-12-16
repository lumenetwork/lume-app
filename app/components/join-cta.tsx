import { Link } from "react-router";

import { InviteShapes } from "./brand-shapes";
import { Reveal } from "./reveal";

/** The invitation to join that closes most pages. */
export function JoinCta() {
  return (
    <section aria-labelledby="join-cta-title" className="container-site mt-16">
      <Reveal className="flex flex-col gap-8 bg-surface-alt p-6 sm:p-12 md:flex-row md:items-end md:justify-between">
        <div className="max-w-[36rem]">
          <h2 id="join-cta-title" className="text-heading-1">
            Interested in joining us?
          </h2>
          <p className="mt-4 text-body-lg">
            New members are welcome! The standard annual contribution is US$72 for member access to all
            calls, forums and gatherings.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link to="/sign-up" className="btn">
              Join us
            </Link>
            <Link to="/apply-to-join" className="btn btn-secondary">
              How joining works
            </Link>
          </div>
        </div>
        <InviteShapes className="w-48 shrink-0 self-end md:w-[288px]" />
      </Reveal>
    </section>
  );
}
