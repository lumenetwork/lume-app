const TEST_SITE_KEY = "1x00000000000000000000AA";

/**
 * Renders Cloudflare Turnstile on public forms. When Turnstile's documented test key is
 * active, includes a deterministic fallback token so offline local previews and e2e tests work.
 */
export function TurnstileWidget({ siteKey }: { siteKey: string | null }) {
  if (!siteKey) return null;

  return (
    <div className="pt-2">
      <div className="cf-turnstile" data-sitekey={siteKey} />
      {siteKey === TEST_SITE_KEY ? (
        <input type="hidden" name="cf-turnstile-response" value="test-turnstile-token" />
      ) : (
        <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
      )}
    </div>
  );
}
