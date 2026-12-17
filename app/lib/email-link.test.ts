import { describe, expect, test } from "vitest";

import { readEmailLink } from "./email-link";

describe("readEmailLink", () => {
  test("reads a sign-in link's token from a query string or form", () => {
    const hash = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6071829";
    expect(readEmailLink(new URLSearchParams({ type: "email", token_hash: hash }))).toEqual({
      tokenHash: hash,
      type: "email",
    });

    const form = new FormData();
    form.set("token_hash", hash);
    form.set("type", "email");
    expect(readEmailLink(form)).toEqual({ tokenHash: hash, type: "email" });
  });

  test("rejects links without a token, with another type, or with a malformed token", () => {
    expect(readEmailLink(new URLSearchParams({ type: "email" }))).toBeNull();
    expect(readEmailLink(new URLSearchParams({ type: "recovery", token_hash: "abcdef0123456789" }))).toBeNull();
    expect(readEmailLink(new URLSearchParams({ token_hash: "abcdef0123456789" }))).toBeNull();
    expect(readEmailLink(new URLSearchParams({ type: "email", token_hash: "<script>" }))).toBeNull();
  });
});
