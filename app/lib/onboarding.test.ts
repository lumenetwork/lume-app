import { describe, expect, test } from "vitest";

import {
  nextOnboardingPath,
  parseClaimForm,
  parseColdApplicationForm,
  parseWelcomeIntroForm,
  parseWelcomeProfileForm,
} from "./onboarding";

describe("nextOnboardingPath", () => {
  const now = new Date();

  test("routes deactivated, archive claim, pending, and onboarding steps in order", () => {
    expect(
      nextOnboardingPath({
        status: "deactivated",
        hasUnclaimedArchive: true,
        agreementsAcceptedAt: null,
        profileCompletedAt: null,
        introductionCompletedAt: null,
      }),
    ).toBe("/deactivated");

    expect(
      nextOnboardingPath({
        status: "pending",
        hasUnclaimedArchive: true,
        agreementsAcceptedAt: null,
        profileCompletedAt: null,
        introductionCompletedAt: null,
      }),
    ).toBe("/claim");

    expect(
      nextOnboardingPath({
        status: "pending",
        hasUnclaimedArchive: false,
        agreementsAcceptedAt: null,
        profileCompletedAt: null,
        introductionCompletedAt: null,
      }),
    ).toBe("/pending");

    expect(
      nextOnboardingPath({
        status: "active",
        hasUnclaimedArchive: false,
        agreementsAcceptedAt: null,
        profileCompletedAt: null,
        introductionCompletedAt: null,
      }),
    ).toBe("/welcome/agreements");

    expect(
      nextOnboardingPath({
        status: "active",
        hasUnclaimedArchive: false,
        agreementsAcceptedAt: now,
        profileCompletedAt: null,
        introductionCompletedAt: null,
      }),
    ).toBe("/welcome/profile");

    expect(
      nextOnboardingPath({
        status: "active",
        hasUnclaimedArchive: false,
        agreementsAcceptedAt: now,
        profileCompletedAt: now,
        introductionCompletedAt: null,
      }),
    ).toBe("/welcome/introduction");

    expect(
      nextOnboardingPath({
        status: "active",
        hasUnclaimedArchive: false,
        agreementsAcceptedAt: now,
        profileCompletedAt: now,
        introductionCompletedAt: now,
      }),
    ).toBe("/dashboard");
  });
});

describe("onboarding form parsers", () => {
  test("parses claim form and requires ethos agreement", () => {
    const form = new FormData();
    form.set("firstName", "Ada");
    form.set("lastName", "Lovelace");
    form.set("location", "London");
    form.set("countryCode", "gb");
    form.set("shortBio", "Mathematician & writer.");
    form.set("introduction", "Excited to reconnect with fellow practitioners.");
    expect(parseClaimForm(form).ok).toBe(false);

    form.set("agreed", "on");
    const ok = parseClaimForm(form);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.value.countryCode).toBe("GB");
  });

  test("parses cold application form without passwords or payment fields", () => {
    const form = new FormData();
    form.set("firstName", "Grace");
    form.set("lastName", "Hopper");
    form.set("email", "Grace@Example.ORG");
    form.set("location", "New York");
    form.set("countryCode", "US");
    form.set("introduction", "Practicing developmental coaching and organizational inquiry.");
    form.set("referralNote", "Heard from a colleague.");
    form.set("agreed", "on");

    const res = parseColdApplicationForm(form);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.email).toBe("grace@example.org");
  });

  test("validates welcome profile and introduction steps", () => {
    const pForm = new FormData();
    pForm.set("firstName", "Ada");
    pForm.set("lastName", "Lovelace");
    pForm.set("location", "London");
    pForm.set("countryCode", "GB");
    pForm.set("timeZone", "Europe/London");
    pForm.set("shortBio", "");
    expect(parseWelcomeProfileForm(pForm).ok).toBe(true);

    const iForm = new FormData();
    iForm.set("introduction", "Too short");
    expect(parseWelcomeIntroForm(iForm).ok).toBe(false);
    iForm.set("introduction", "Looking forward to exploring constructive-developmental theory together.");
    expect(parseWelcomeIntroForm(iForm).ok).toBe(true);
  });
});
