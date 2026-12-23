import { useEffect, useState, type ReactNode } from "react";
import { Form, useNavigation } from "react-router";

import { TurnstileWidget } from "~/components/turnstile-widget";

/**
 * How long Resend waits after an email is sent: long enough that most members find the first
 * email instead. Supabase Auth's own limit between sign-in emails to one address (Authentication →
 * Rate Limits, 60 seconds by default) must stay shorter, or an early Resend fails with
 * "We couldn't send the sign-in email".
 */
export const RESEND_AFTER_SECONDS = 90;

/**
 * Seconds until Resend is allowed. `sendId` is new with each email sent; the wait is timed by
 * this browser's clock from when that send arrived, so a skewed clock can't shorten or lengthen it.
 */
function useSecondsUntilResend(sendId: string | undefined): number {
  const [left, setLeft] = useState(RESEND_AFTER_SECONDS);
  useEffect(() => {
    const start = Date.now();
    const tick = () =>
      setLeft(Math.max(0, Math.ceil(RESEND_AFTER_SECONDS - (Date.now() - start) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [sendId]);
  return left;
}

/**
 * The second stage of email sign-in: the member enters the 6-digit code from the email just sent,
 * or, after a wait, has it sent again. `resendIntent` posts the email back to the page's action.
 */
export function EmailCodeStep({
  sentTo,
  sendId,
  resendIntent,
  turnstileSiteKey,
  verifyLabel = "Verify code",
  onChangeEmail,
  children,
}: {
  sentTo: string;
  sendId: string | undefined;
  resendIntent: string;
  turnstileSiteKey: string | null;
  verifyLabel?: string;
  onChangeEmail?: () => void;
  children: ReactNode;
}) {
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const submitting = navigation.formData?.get("intent");
  const secondsLeft = useSecondsUntilResend(sendId);

  return (
    <div>
      {children}
      <p className="mt-2 text-sm text-ink">
        It could take a minute or two to arrive. If it doesn&rsquo;t, check your spam folder.
      </p>

      <Form method="post" className="mt-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="email" value={sentTo} />
        <div className="min-w-[180px] flex-1">
          <label htmlFor="otp-token" className="mb-1 block text-sm font-bold text-muted">
            6-digit code
          </label>
          <input
            id="otp-token"
            name="token"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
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
          className="btn disabled:opacity-60"
        >
          {submitting === "verify_otp" ? "Verifying..." : verifyLabel}
        </button>
      </Form>

      <Form method="post" className="mt-5">
        <input type="hidden" name="email" value={sentTo} />
        <TurnstileWidget siteKey={turnstileSiteKey} appearance="interaction-only" />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <button
            type="submit"
            name="intent"
            value={resendIntent}
            disabled={busy || secondsLeft > 0}
            className="cursor-pointer text-brand underline disabled:cursor-default disabled:text-muted disabled:no-underline"
          >
            {submitting === resendIntent
              ? "Sending..."
              : secondsLeft > 0
                ? `Resend email in ${secondsLeft} s`
                : "Resend email"}
          </button>
          {onChangeEmail && (
            <button
              type="button"
              onClick={onChangeEmail}
              className="cursor-pointer text-brand underline"
            >
              Use a different email
            </button>
          )}
        </div>
        {secondsLeft === 0 && (
          <p className="mt-2 text-sm text-muted">If you resend, use the code from the newest email.</p>
        )}
      </Form>
    </div>
  );
}
