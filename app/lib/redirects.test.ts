import { describe, expect, test } from "vitest";

import { redirectFor } from "./redirects";

const at = (url: string) => redirectFor(new URL(url));

describe("redirectFor", () => {
  test.each([
    ["/login", "/sign-in"],
    ["/login/", "/sign-in"],
    ["/homepage", "/"],
    ["/myprofile", "/settings/profile"],
    ["/members", "/directory"],
    ["/members/members-map", "/network"],
    ["/events-calendar", "/calendar"],
    ["/need-help", "/contact"],
  ])("moves the old page %s to %s for good", (from, to) => {
    expect(at(`https://lumenetwork.org${from}`)).toEqual({
      location: `https://lumenetwork.org${to}`,
      status: 301,
    });
  });

  test.each([
    ["/calls", "/dashboard"],
    ["/calls/podcasts", "/dashboard"],
    ["/call/ad-and-politics-emea", "/dashboard"],
    ["/forums/forum/archive", "/dashboard"],
    ["/topic/member-introductions/", "/dashboard"],
    ["/conference/seattle-2025", "/dashboard"],
    ["/gather_session/coffee-tea", "/dashboard"],
    ["/renewal", "/dashboard"],
    ["/gathering-seattle-2025", "/"],
  ])("sends %s to %s until its content is imported", (from, to) => {
    expect(at(`https://lumenetwork.org${from}`)).toEqual({
      location: `https://lumenetwork.org${to}`,
      status: 302,
    });
  });

  test("redirects old addresses on the workers.dev address too", () => {
    expect(at("https://lume-app.lumenetwork.workers.dev/login")?.location).toBe(
      "https://lume-app.lumenetwork.workers.dev/sign-in",
    );
  });

  test("drops an old address's query string", () => {
    expect(at("https://lumenetwork.org/login?redirect=x")?.location).toBe(
      "https://lumenetwork.org/sign-in",
    );
  });

  test.each([
    "https://lumenetwork.org/",
    "https://lumenetwork.org/about",
    "https://lumenetwork.org/sign-up",
    "https://lumenetwork.org/board-members/jim-wicks",
    "https://lumenetwork.org/members/3f1c2b9e-0000-4000-8000-000000000000",
    "https://lumenetwork.org/callback",
    "https://lumenetwork.org/calendar",
    "https://lume-app.lumenetwork.workers.dev/dashboard",
  ])("serves %s", (url) => {
    expect(at(url)).toBeNull();
  });

  test("sends www to the bare domain, keeping the path and query", () => {
    expect(at("http://www.lumenetwork.org/events/abc?view=month")).toEqual({
      location: "https://lumenetwork.org/events/abc?view=month",
      status: 301,
    });
  });

  test("never sends www to another site, however the path starts", () => {
    for (const path of ["//example.com/x", "/\\example.com/x"]) {
      expect(at(`https://www.lumenetwork.org${path}`)?.location).toBe("https://lumenetwork.org//example.com/x");
    }
  });

  test("sends an old address on www straight to its replacement", () => {
    expect(at("https://www.lumenetwork.org/login")).toEqual({
      location: "https://lumenetwork.org/sign-in",
      status: 301,
    });
  });
});
