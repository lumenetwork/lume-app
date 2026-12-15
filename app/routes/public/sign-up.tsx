import { useId } from "react";

import { countries } from "~/content/countries";
import type { Route } from "./+types/sign-up";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Sign Up" }];
}

const contributions = [
  { value: "standard", label: "Standard (US$72.00)" },
  { value: "student", label: "Student (US$36.00)" },
  { value: "benefactor", label: "Benefactor (US$144.00)" },
] as const;

function Label({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[15px] font-bold text-muted">
      {children} <span className="text-red-600">*</span>
    </label>
  );
}

function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <input id={id} required className="field" {...input} />
    </div>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-6 mb-4 text-[21.9px] leading-tight font-medium text-brand-dark">{children}</h2>;
}

export default function SignUp() {
  const id = useId();
  return (
    <div className="container-narrow pt-2.5 pb-9">
      <h1 className="mt-4 mb-9 text-heading-1 font-medium text-brand-dark">Join the Lume Network</h1>

      {/* Sign-up and payment aren't built yet, so the form does nothing. */}
      <form method="post" onSubmit={(event) => event.preventDefault()}>
        <SectionHeading>Account Settings</SectionHeading>
        <div className="space-y-6">
          <Field label="Email:" name="email" type="email" autoComplete="email" />
          <Field label="Password:" name="password" type="password" autoComplete="new-password" />
          <Field label="Confirm Password:" name="confirmPassword" type="password" autoComplete="new-password" />
        </div>

        <SectionHeading>Profile Settings</SectionHeading>
        <div className="space-y-6">
          <Field label="First Name" name="firstName" autoComplete="given-name" />
          <Field label="Last Name" name="lastName" autoComplete="family-name" />
          <div className="space-y-4">
            <Field
              label="Address"
              name="addressLine1"
              autoComplete="address-line1"
              placeholder="Street address (not shown publicly on the site)"
            />
            <input
              name="addressLine2"
              aria-label="Address line 2"
              autoComplete="address-line2"
              className="field"
            />
          </div>
          <Field label="City" name="city" autoComplete="address-level2" />
          <Field label="State" name="state" autoComplete="address-level1" />
          <Field label="Postcode" name="postcode" autoComplete="postal-code" />
          <div>
            <Label htmlFor={`${id}-country`}>Country</Label>
            <select
              id={`${id}-country`}
              name="country"
              required
              autoComplete="country"
              defaultValue="US"
              className="field w-auto py-1.5 text-[13px]"
            >
              {countries.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <SectionHeading>Member Introduction</SectionHeading>
        <Label htmlFor={`${id}-introduction`}>Introduction</Label>
        <textarea
          id={`${id}-introduction`}
          name="introduction"
          required
          placeholder="Tell us about yourself..."
          className="field h-28"
        />
        <p className="mt-4">
          This will be automatically posted to the Member Introductions forum so that we can get to know
          each other better. Remember to include something about yourself that will surprise us or make us
          smile.
        </p>

        <fieldset>
          <legend>
            <SectionHeading>Membership Contribution</SectionHeading>
          </legend>
          <div className="space-y-5 text-[15px]">
            {contributions.map(({ value, label }) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="contribution" value={value} defaultChecked={value === "standard"} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <p className="mt-7 mb-6 rounded-md bg-[#ffffe0] px-4 py-2 text-black">
          You will be sent to PayPal to complete your initial payment
        </p>
        <button type="submit" className="btn">
          Sign Up Now
        </button>
      </form>
    </div>
  );
}
