import { useState } from "react";
import { Form, useNavigation } from "react-router";

import { EmailCodeStep } from "~/components/email-code-step";
import { TurnstileWidget } from "~/components/turnstile-widget";

/**
 * Reusable passwordless sign-in form supporting Email Magic Link, 6-digit OTP verification,
 * Google OAuth, and Turnstile verification on email sends. Once an email is sent, the code step
 * replaces the email form until the member asks to use a different email.
 */
export function SignInForm({
  googleEnabled,
  turnstileSiteKey,
  error,
  sentTo,
  sendId,
  defaultEmail,
  submitLabel = "Send sign-in link",
  showTurnstile = true,
}: {
  googleEnabled: boolean;
  turnstileSiteKey: string | null;
  error: string | null;
  sentTo: string | null;
  sendId: string | null;
  defaultEmail?: string;
  submitLabel?: string;
  showTurnstile?: boolean;
}) {
  const busy = useNavigation().state !== "idle";

  // The code step stays up through a wrong code or a failed resend, which return no `sendId`;
  // each email sent shows it again, for the address it went to.
  const [codeStep, setCodeStep] = useState({ sendId, sentTo, changingEmail: false });
  if (sendId && sendId !== codeStep.sendId) {
    setCodeStep({ sendId, sentTo, changingEmail: false });
  }
  const codeEmail = codeStep.changingEmail ? null : codeStep.sentTo;

  const errorMessage = error && (
    <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
      {error}
    </p>
  );

  if (codeEmail) {
    return (
      <div role="status" className="space-y-4">
        {errorMessage}
        <EmailCodeStep
          sentTo={codeEmail}
          sendId={codeStep.sendId}
          resendIntent="email"
          turnstileSiteKey={showTurnstile ? turnstileSiteKey : null}
          onChangeEmail={() => setCodeStep({ ...codeStep, changingEmail: true })}
        >
          <h2 className="text-heading-3 font-medium text-brand-dark">Check your inbox</h2>
          <p className="mt-2 text-sm text-ink">
            We sent a sign-in link and a 6-digit code to <strong>{codeEmail}</strong>. Click the link
            in your email, or enter the code below.
          </p>
        </EmailCodeStep>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {errorMessage}

      {googleEnabled && (
        <div>
          <Form method="post">
            <button
              type="submit"
              name="intent"
              value="google"
              disabled={busy}
              className="w-full cursor-pointer rounded border border-[#bbb] bg-white px-4 py-2.5 text-center font-medium text-ink transition hover:border-brand disabled:opacity-60"
            >
              Continue with Google
            </button>
          </Form>
          <div className="my-4 flex items-center gap-3 text-xs uppercase tracking-wider text-muted">
            <span className="h-px flex-1 bg-[#ddd]" />
            <span>or by email</span>
            <span className="h-px flex-1 bg-[#ddd]" />
          </div>
        </div>
      )}

      <Form method="post" className="space-y-4">
        <div>
          <label htmlFor="sign-in-email" className="mb-1 block text-[15px] font-bold text-muted">
            Email address
          </label>
          <input
            id="sign-in-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={codeStep.sentTo ?? defaultEmail ?? ""}
            placeholder="you@example.com"
            className="field"
          />
        </div>
        {showTurnstile && <TurnstileWidget siteKey={turnstileSiteKey} />}
        <button
          type="submit"
          name="intent"
          value="email"
          disabled={busy}
          className="btn disabled:opacity-60"
        >
          {busy ? "Sending..." : submitLabel}
        </button>
      </Form>
    </div>
  );
}
