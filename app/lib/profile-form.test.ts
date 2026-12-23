import { describe, expect, test } from "vitest";

import { parsePrivateAddressForm, parseProfileEditForm } from "./profile-form";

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

  test("counts line breaks as the page does, so an introduction at the limit saves", () => {
    // The page allows 5,000 characters with each break as one; the browser posts each as two.
    const introduction = "a\n".repeat(2499) + "zz";
    const form = new FormData();
    form.set("firstName", "Ada");
    form.set("lastName", "Lovelace");
    form.set("location", "London");
    form.set("countryCode", "GB");
    form.set("timeZone", "Europe/London");
    form.set("introduction", introduction.replaceAll("\n", "\r\n"));
    expect(parseProfileEditForm(form)).toMatchObject({ ok: true, value: { introduction } });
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
