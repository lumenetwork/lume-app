import { expect, test } from "vitest";

import { renderHtml } from "~/lib/test-render";
import SettingsProfile from "./settings-profile";

const loaderData = {
  profile: {
    id: "1",
    email: "ada@example.org",
    firstName: "Ada",
    lastName: "Lovelace",
    avatarR2Key: null,
    shortBio: "",
    introduction: "",
    location: "London",
    countryCode: "GB",
    timeZone: "Europe/London",
    showEmail: false,
    contactLinks: [],
  },
  privateAddress: { addressLine1: "", addressLine2: "", city: "", stateRegion: "", postalCode: "", countryCode: "" },
  affiliations: [],
  organizations: [],
  questions: [],
  answers: {},
  isAdmin: false,
  editSurveyMode: false,
};

const render = (actionData?: unknown) =>
  renderHtml(<SettingsProfile {...({ loaderData, actionData } as unknown as React.ComponentProps<typeof SettingsProfile>)} />);

test("the profile form says why it refused each field", () => {
  const fields = ["firstName", "lastName", "location", "countryCode", "timeZone", "shortBio", "introduction", "avatarR2Key", "contactLinks"];
  const html = render({ profileErrors: Object.fromEntries(fields.map((f) => [f, `Problem with ${f}.`])) });
  for (const field of fields) expect(html).toContain(`Problem with ${field}.`);
  expect(render()).not.toContain('role="alert"');
});
