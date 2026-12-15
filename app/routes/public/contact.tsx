import { useId } from "react";
import { Link } from "react-router";

import banner from "~/assets/images/banners/contact.jpg";
import { JoinCta } from "~/components/join-cta";
import { Masthead } from "~/components/masthead";
import { PageBody } from "~/components/page-body";
import type { Route } from "./+types/contact";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Contact" }];
}

/** A text field whose label only screen readers announce; sighted visitors see its placeholder. */
function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input id={id} placeholder={label} className="field" {...input} />
    </div>
  );
}

export default function Contact() {
  const messageId = useId();
  return (
    <>
      <Masthead title="Contact" image={banner} />
      <PageBody>
        <h2>Get in contact with us</h2>
        <p>
          If you are applying to join Lume Network, please visit the <Link to="/sign-up">do that here</Link>{" "}
          page. For all other enquires, please fill out the form below and we will be in touch.
        </p>
      </PageBody>

      {/* Sending isn't built yet, so the form does nothing. */}
      <form
        method="post"
        onSubmit={(event) => event.preventDefault()}
        className="container-narrow my-[55px] space-y-4 pt-4"
      >
        <div className="grid gap-4 md:grid-cols-2 md:gap-x-[4%]">
          <Field label="First Name" name="firstName" autoComplete="given-name" />
          <Field label="Last Name" name="lastName" autoComplete="family-name" />
          <Field label="Email" name="email" type="email" autoComplete="email" />
          <Field label="Phone" name="phone" type="tel" autoComplete="tel" />
        </div>
        <div className="pt-4">
          <label htmlFor={messageId} className="sr-only">
            Message
          </label>
          <textarea id={messageId} name="message" placeholder="Message" className="field h-28" />
        </div>
        <div className="pt-4">
          <button type="submit" className="btn">
            Submit
          </button>
        </div>
      </form>

      <JoinCta />
    </>
  );
}
