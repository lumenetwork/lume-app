import { Link } from "react-router";

import joinCtaImage from "~/assets/images/join-cta.png";

/** The invitation to join that closes most pages. */
export function JoinCta() {
  return (
    <section
      className="my-[55px] bg-mist bg-[image:var(--cta-image)] bg-size-[593px_auto] bg-right-bottom bg-no-repeat min-[1367px]:bg-size-[41.18%_auto]"
      style={{ "--cta-image": `url(${joinCtaImage})` } as React.CSSProperties}
    >
      <div className="container-site py-[50px]">
        <div className="mx-auto rounded-[20px] bg-white p-[30px] text-center sm:size-[450px] sm:rounded-full sm:px-10 sm:pt-[95px] sm:pb-0">
          <h2 className="text-2xl leading-tight font-bold text-brand-dark sm:text-4xl">
            Interested in
            <br />
            joining us?
          </h2>
          <p className="mt-4 mb-6">
            New members are welcome! The standard annual contribution is US$72 for member access to all
            calls, forums, and gatherings.
          </p>
          <Link to="/sign-up" draggable={false} className="btn">
            Join Us
          </Link>
        </div>
      </div>
    </section>
  );
}
