import { expect, test } from "vitest";

import { renderHtml } from "~/lib/test-render";
import WelcomeStep from "./welcome";

const loaderData = {
  step: "profile",
  returning: false,
  fromSignUp: false,
  orgSuggestion: null,
  profile: { firstName: "", lastName: "", location: "", countryCode: "US", timeZone: "", shortBio: "", introduction: "" },
};

const render = (actionData?: unknown) =>
  renderHtml(<WelcomeStep {...({ loaderData, actionData } as unknown as React.ComponentProps<typeof WelcomeStep>)} />);

test("the welcome profile step says why it refused each field", () => {
  const fields = ["firstName", "lastName", "location", "countryCode", "timeZone"];
  const html = render({ errors: Object.fromEntries(fields.map((f) => [f, `Problem with ${f}.`])) });
  for (const field of fields) expect(html).toContain(`Problem with ${field}.`);
  expect(html.match(/aria-describedby="/g)).toHaveLength(fields.length);
  expect(render()).not.toContain('role="alert"');
});
