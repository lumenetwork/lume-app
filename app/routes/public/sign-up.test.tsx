import { expect, test } from "vitest";

import { renderHtml } from "~/lib/test-render";
import SignUp from "./sign-up";

const render = (actionData?: unknown) =>
  renderHtml(
    <SignUp
      {...({ loaderData: { turnstileSiteKey: null, prefillEmail: "" }, actionData } as unknown as React.ComponentProps<typeof SignUp>)}
    />,
  );

test("the application says why it refused each field, and keeps what was typed", () => {
  const names = ["firstName", "lastName", "email", "location", "countryCode", "introduction", "referralNote"];
  const html = render({
    errors: Object.fromEntries(names.map((n) => [n, `Problem with ${n}.`])),
    fields: { firstName: "Ada", introduction: "Hello there" },
  });
  for (const name of names) expect(html).toContain(`Problem with ${name}.`);
  expect(html.match(/aria-describedby="/g)).toHaveLength(names.length);
  expect(html).toContain('value="Ada"');
  expect(html).toContain("Hello there");
});

test("once the code is sent, a returning member is told there's no need to apply", () => {
  expect(render({ sentTo: "ada@example.org", sendId: "1", recognizedArchiveEmail: null })).toContain("Confirm your email to finish applying");
  expect(render({ sentTo: "ada@example.org", sendId: "1", recognizedArchiveEmail: "ada@example.org" })).toContain("We recognize your email");
});
