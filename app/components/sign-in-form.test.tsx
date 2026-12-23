import { describe, expect, test } from "vitest";

import { renderHtml } from "~/lib/test-render";
import { SignInForm } from "./sign-in-form";

const form = { googleEnabled: false, turnstileSiteKey: null, answer: undefined };

describe("SignInForm", () => {
  test("asks for an email, filled in when it's known, and offers Google only when it's on", () => {
    const html = renderHtml(<SignInForm {...form} defaultEmail="ada@example.org" />);
    expect(html).toContain('value="ada@example.org"');
    expect(html).not.toContain("Google");
    expect(renderHtml(<SignInForm {...form} googleEnabled />)).toContain("Continue with Google");
  });

  test("moves on to the code once an email is sent", () => {
    const html = renderHtml(<SignInForm {...form} answer={{ error: null, sentTo: "ada@example.org", sendId: "1" }} />);
    expect(html).toContain("Check your inbox");
    expect(html).toContain("6-digit code");
  });

  test("explains an expired link until a new one is sent", () => {
    const linkError = "That sign-in link has expired.";
    expect(renderHtml(<SignInForm {...form} linkError={linkError} />)).toContain(linkError);
    expect(
      renderHtml(<SignInForm {...form} linkError={linkError} answer={{ error: null, sentTo: "ada@example.org", sendId: "1" }} />),
    ).not.toContain(linkError);
  });
});
