import { Form, useNavigation } from "react-router";

import { TurnstileWidget } from "~/components/turnstile-widget";

/**
 * Reusable passwordless sign-in form supporting Email Magic Link, 6-digit OTP verification,
 * Google OAuth, and Turnstile verification on email sends.
 */
export function SignInForm({
  googleEnabled,
  turnstileSiteKey,
  error,
  sentTo,
  defaultEmail,
  submitLabel = "Send sign-in link",
  showTurnstile = true,
}: {
  googleEnabled: boolean;
  turnstileSiteKey: string | null;
  error: string | null;
  sentTo: string | null;
  defaultEmail?: string;
  submitLabel?: string;
  showTurnstile?: boolean;
}) {
  const busy = useNavigation().state !== "idle";

  return (
    <div className="space-y-6">
      {sentTo && (
        <div role="status" className="bg-info p-6 text-on-highlight">
          <h2 className="text-heading-3">Check your inbox</h2>
          <p className="mt-2 text-sm text-ink">
            We sent a sign-in link and a 6-digit code to <strong>{sentTo}</strong>. Click the link
            in your email, or enter the 6-digit code below.
          </p>
          <Form method="post" className="mt-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="email" value={sentTo} />
            <div className="min-w-[180px] flex-1">
              <label htmlFor="otp-token" className="field-label">
                6-digit code
              </label>
              <input
                id="otp-token"
                name="token"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                placeholder="123456"
                className="field"
              />
            </div>
            <button
              type="submit"
              name="intent"
              value="verify_otp"
              disabled={busy}
              className="btn"
            >
              {busy ? "Verifying..." : "Verify code"}
            </button>
          </Form>
        </div>
      )}

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {googleEnabled && (
        <div>
          <Form method="post">
            <button
              type="submit"
              name="intent"
              value="google"
              disabled={busy}
              className="btn btn-secondary w-full"
            >
              Continue with Google
            </button>
          </Form>
          <div className="my-4 flex items-center gap-3 text-sm text-ink-muted">
            <span className="h-px flex-1 bg-border-subtle" />
            <span>or by email</span>
            <span className="h-px flex-1 bg-border-subtle" />
          </div>
        </div>
      )}

      <Form method="post" className="space-y-4">
        <div>
          <label htmlFor="sign-in-email" className="field-label">
            Email address
          </label>
          <input
            id="sign-in-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={sentTo ?? defaultEmail ?? ""}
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
          className="btn"
        >
          {busy ? "Sending..." : submitLabel}
        </button>
      </Form>
    </div>
  );
}
