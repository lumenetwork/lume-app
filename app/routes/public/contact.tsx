import { useId } from "react";
import { data, Form, Link, useNavigation } from "react-router";

import banner from "~/assets/images/banners/contact.jpg";
import { JoinCta } from "~/components/join-cta";
import { Masthead } from "~/components/masthead";
import { PageBody } from "~/components/page-body";
import { TurnstileWidget } from "~/components/turnstile-widget";
import { servicesContext } from "~/context";
import { parseContactForm, type ContactFormFields } from "~/lib/validation";
import type { Route } from "./+types/contact";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Contact" }];
}

export function loader({ context }: Route.LoaderArgs) {
  const { settings } = context.get(servicesContext);
  return { turnstileSiteKey: settings.turnstileSiteKey };
}

type ActionData =
  | { sent: true; email: string }
  | {
      sent: false;
      formError?: string;
      errors?: Partial<Record<keyof ContactFormFields, string>>;
      fields?: ContactFormFields;
    };

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const form = await request.formData();

  const turnstile = await services.verifyTurnstile(form.get("cf-turnstile-response"), "form");
  if (!turnstile.ok) {
    return data<ActionData>(
      { sent: false, formError: turnstile.error },
      { status: turnstile.status },
    );
  }

  const parsed = parseContactForm(form);
  if (!parsed.ok) {
    return data<ActionData>(
      { sent: false, errors: parsed.errors, fields: parsed.fields },
      { status: 400 },
    );
  }

  const { firstName, lastName, email, phone, message } = parsed.value;
  let submissionId: string | null = null;
  try {
    const [row] = await services.db()<{ id: string }[]>`
      insert into public.contact_submissions (first_name, last_name, email, phone, message)
      values (${firstName}, ${lastName}, ${email}, ${phone}, ${message})
      returning id
    `;
    submissionId = row?.id ?? null;
  } catch (error) {
    // Allow offline local dev preview without Postgres only while Postmark is also unconfigured.
    if (services.settings.postmarkConfigured) throw error;
  }

  const delivery = await services.sendEmail({
    to: services.settings.contactEmail,
    replyTo: `${firstName} ${lastName} <${email}>`,
    subject: `Contact form inquiry from ${firstName} ${lastName}`,
    textBody: [
      `Name: ${firstName} ${lastName}`,
      `Email: ${email}`,
      phone ? `Phone: ${phone}` : null,
      "",
      message,
    ]
      .filter((line) => line !== null)
      .join("\n"),
    stream: "account-events",
    tag: "contact-form",
  });

  if (!delivery.ok) {
    return data<ActionData>(
      {
        sent: false,
        formError: "We saved your message, but couldn't notify the team just now. Please try again shortly.",
        fields: {
          firstName,
          lastName,
          email,
          phone: phone ?? "",
          message,
        },
      },
      { status: 502 },
    );
  }

  if (submissionId) {
    await services.db()`
      update public.contact_submissions set delivered_at = now() where id = ${submissionId}
    `;
  }

  return data<ActionData>({ sent: true, email });
}

/** A text field whose label only screen readers announce; sighted visitors see its placeholder. */
function Field({
  label,
  error,
  ...input
}: { label: string; error?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        placeholder={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="field"
        {...input}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export default function Contact({ loaderData, actionData }: Route.ComponentProps) {
  const messageId = useId();
  const busy = useNavigation().state !== "idle";
  const fields = actionData && !actionData.sent ? actionData.fields : undefined;
  const errors = actionData && !actionData.sent ? actionData.errors : undefined;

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

      <div className="container-narrow my-[55px] pt-4">
        {actionData?.sent ? (
          <div role="status" className="rounded-md border border-brand/30 bg-white p-6 text-ink">
            <h3 className="text-heading-3 font-medium text-brand-dark">Message sent</h3>
            <p className="mt-2">
              Thank you for reaching out. We received your message and will reply to{" "}
              <strong>{actionData.email}</strong> soon.
            </p>
          </div>
        ) : (
          <Form method="post" className="space-y-4">
            {actionData?.formError && (
              <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
                {actionData.formError}
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-2 md:gap-x-[4%]">
              <Field
                label="First Name"
                name="firstName"
                autoComplete="given-name"
                required
                defaultValue={fields?.firstName}
                error={errors?.firstName}
              />
              <Field
                label="Last Name"
                name="lastName"
                autoComplete="family-name"
                required
                defaultValue={fields?.lastName}
                error={errors?.lastName}
              />
              <Field
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                required
                defaultValue={fields?.email}
                error={errors?.email}
              />
              <Field
                label="Phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                defaultValue={fields?.phone}
                error={errors?.phone}
              />
            </div>
            <div className="pt-4">
              <label htmlFor={messageId} className="sr-only">
                Message
              </label>
              <textarea
                id={messageId}
                name="message"
                placeholder="Message"
                required
                defaultValue={fields?.message}
                aria-invalid={errors?.message ? true : undefined}
                className="field h-28"
              />
              {errors?.message && (
                <p role="alert" className="mt-1 text-sm text-red-700">
                  {errors.message}
                </p>
              )}
            </div>
            <TurnstileWidget siteKey={loaderData.turnstileSiteKey} />
            <div className="pt-4">
              <button type="submit" disabled={busy} className="btn disabled:opacity-60">
                {busy ? "Sending..." : "Submit"}
              </button>
            </div>
          </Form>
        )}
      </div>

      <JoinCta />
    </>
  );
}
