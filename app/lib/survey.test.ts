import { describe, expect, test } from "vitest";

import {
  OTHER_OPTION_SENTINEL,
  parseAdminSurveyMutation,
  parsePrivateAddressForm,
  parseProfileEditForm,
  parseSurveyAnswersFromFormData,
  remapRenamedOptionInValues,
  searchOrganizations,
  type SurveyQuestionItem,
} from "./survey";

const SAMPLE_QUESTIONS: SurveyQuestionItem[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    questionKey: "lineages",
    kind: "multi_select",
    label: "Theoretical Lineages",
    helpText: "",
    placeholder: "",
    allowOther: true,
    required: true,
    hidden: false,
    isBuiltIn: true,
    sortOrder: 10,
    options: [
      { id: "o1", questionId: "11111111-1111-4111-8111-111111111111", label: "Integral", sortOrder: 1, hidden: false },
      { id: "o2", questionId: "11111111-1111-4111-8111-111111111111", label: "Sociocracy", sortOrder: 2, hidden: false },
      { id: "o3", questionId: "11111111-1111-4111-8111-111111111111", label: "Retired", sortOrder: 3, hidden: true },
    ],
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    questionKey: "edge",
    kind: "long_text",
    label: "Growing Edge",
    helpText: "",
    placeholder: "",
    allowOther: false,
    required: false,
    hidden: false,
    isBuiltIn: true,
    sortOrder: 20,
    options: [],
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    questionKey: "hidden_q",
    kind: "short_text",
    label: "Hidden question",
    helpText: "",
    placeholder: "",
    allowOther: false,
    required: true,
    hidden: true,
    isBuiltIn: false,
    sortOrder: 30,
    options: [],
  },
];

describe("parseSurveyAnswersFromFormData", () => {
  test("parses multi-select options, conditional Other text, ignores hidden options/questions", () => {
    const form = new FormData();
    form.append(`survey:${SAMPLE_QUESTIONS[0]!.id}`, "integral");
    form.append(`survey:${SAMPLE_QUESTIONS[0]!.id}`, "Retired");
    form.append(`survey:${SAMPLE_QUESTIONS[0]!.id}`, OTHER_OPTION_SENTINEL);
    form.set(`survey_other:${SAMPLE_QUESTIONS[0]!.id}`, "Systems psychodynamics");
    form.set(`survey:${SAMPLE_QUESTIONS[1]!.id}`, "Integrating somatic inquiry");

    const res = parseSurveyAnswersFromFormData(SAMPLE_QUESTIONS, form);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.answers[SAMPLE_QUESTIONS[0]!.id]).toEqual({
      selectedValues: ["Integral"],
      textValue: "",
      otherText: "Systems psychodynamics",
    });
    expect(res.answers[SAMPLE_QUESTIONS[1]!.id]).toEqual({
      selectedValues: [],
      textValue: "Integrating somatic inquiry",
      otherText: "",
    });
    expect(res.answers[SAMPLE_QUESTIONS[2]!.id]).toBeUndefined();
  });

  test("rejects missing required visible question answers", () => {
    const res = parseSurveyAnswersFromFormData(SAMPLE_QUESTIONS, new FormData());
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors[SAMPLE_QUESTIONS[0]!.id]).toContain("Theoretical Lineages");
  });
});

describe("remapRenamedOptionInValues", () => {
  test("renames matching option labels while preserving order and deduplicating", () => {
    expect(
      remapRenamedOptionInValues(["Sociocracy", "Kegan", "Constructive-Developmental"], "kegan", "Constructive-Developmental"),
    ).toEqual(["Sociocracy", "Constructive-Developmental"]);
  });
});

describe("parseProfileEditForm & parsePrivateAddressForm", () => {
  test("rejects unsafe contact link schemes and accepts valid profile + affiliations", () => {
    const bad = new FormData();
    bad.set("firstName", "Ada");
    bad.set("lastName", "Lovelace");
    bad.set("location", "London");
    bad.set("countryCode", "GB");
    bad.set("timeZone", "Europe/London");
    bad.append("contactLinkKind", "website");
    bad.append("contactLinkLabel", "Site");
    bad.append("contactLinkUrl", "javascript:alert(1)");

    const badRes = parseProfileEditForm(bad);
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) expect(badRes.errors.contactLinks).toBeTruthy();

    const good = new FormData();
    good.set("firstName", "Ada");
    good.set("lastName", "Lovelace");
    good.set("location", "London");
    good.set("countryCode", "gb");
    good.set("timeZone", "Europe/London");
    good.set("shortBio", "Systems thinker");
    good.set("introduction", "Working with developmental frameworks.");
    good.set("showEmail", "on");
    good.set("avatarR2Key", "11111111-1111-4111-8111-111111111111.jpg");
    good.append("contactLinkKind", "website");
    good.append("contactLinkLabel", "Notes");
    good.append("contactLinkUrl", "https://lumenetwork.org");
    good.append("affiliationOrgId", "22222222-2222-4222-8222-222222222222");
    good.append("affiliationRoleTitle", "Researcher");

    const goodRes = parseProfileEditForm(good);
    expect(goodRes.ok).toBe(true);
    if (!goodRes.ok) return;
    expect(goodRes.value.countryCode).toBe("GB");
    expect(goodRes.value.showEmail).toBe(true);
    expect(goodRes.value.contactLinks).toEqual([
      { kind: "website", label: "Notes", url: "https://lumenetwork.org/" },
    ]);
    expect(goodRes.value.affiliations).toEqual([
      { organizationId: "22222222-2222-4222-8222-222222222222", roleTitle: "Researcher" },
    ]);
  });

  test("requires street line and city if partial private address is entered", () => {
    const partial = new FormData();
    partial.set("postalCode", "02110");
    partial.set("addressCountryCode", "US");
    expect(parsePrivateAddressForm(partial).ok).toBe(false);

    const complete = new FormData();
    complete.set("addressLine1", "100 Commons Way");
    complete.set("city", "Boston");
    complete.set("stateRegion", "MA");
    complete.set("postalCode", "02110");
    complete.set("addressCountryCode", "US");
    expect(parsePrivateAddressForm(complete).ok).toBe(true);

    const noCountry = new FormData();
    noCountry.set("addressLine1", "100 Commons Way");
    noCountry.set("city", "Boston");
    noCountry.set("addressCountryCode", "");
    expect(parsePrivateAddressForm(noCountry)).toMatchObject({ ok: true, value: { countryCode: "" } });

    const cleared = new FormData();
    cleared.set("addressCountryCode", "CA");
    expect(parsePrivateAddressForm(cleared)).toMatchObject({ ok: true, value: { countryCode: "" } });
  });
});

describe("parseAdminSurveyMutation & searchOrganizations", () => {
  test("parses admin question and option mutations", () => {
    const form = new FormData();
    form.set("surveyAction", "rename_option");
    form.set("optionId", "11111111-1111-4111-8111-111111111111");
    form.set("label", "Updated Label");
    const parsed = parseAdminSurveyMutation(form);
    expect(parsed).toEqual({
      ok: true,
      mutation: {
        action: "rename_option",
        optionId: "11111111-1111-4111-8111-111111111111",
        label: "Updated Label",
      },
    });
  });

  test("ranks exact, prefix, and fuzzy organization matches", () => {
    const orgs = [
      { id: "1", name: "Center for Leadership Maturity" },
      { id: "2", name: "Lume Research Collective" },
      { id: "3", name: "Lectica" },
    ];
    expect(searchOrganizations(orgs, "lect").map((o) => o.name)).toEqual([
      "Lectica",
      "Lume Research Collective",
    ]);
    expect(searchOrganizations(orgs, "lume").map((o) => o.name)).toEqual([
      "Lume Research Collective",
    ]);
  });
});
