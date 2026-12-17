import { describe, expect, test } from "vitest";

import {
  canViewMediaObject,
  extensionOf,
  looksLikeImage,
  looksLikeMedia,
  MEDIA_TYPES,
  mediaKeyFromUrl,
} from "./media";

describe("media helpers", () => {
  test("never allows SVG or HTML uploads", () => {
    expect(MEDIA_TYPES.svg).toBeUndefined();
    expect(MEDIA_TYPES.html).toBeUndefined();
    expect(MEDIA_TYPES.htm).toBeUndefined();
  });

  test("parses valid media keys and rejects path traversal", () => {
    const key = "12345678-1234-4123-8123-1234567890ab.png";
    expect(mediaKeyFromUrl(`/media/${key}`)).toBe(key);
    expect(mediaKeyFromUrl("/media/../secret.png")).toBeNull();
    expect(extensionOf("Photo.PNG")).toBe("png");
  });

  test("validates magic bytes and rejects spoofed extensions", () => {
    const pngHead = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const pdfHead = new TextEncoder().encode("%PDF-1.7\n");
    const htmlBytes = new TextEncoder().encode("<script>alert(1)</script>");

    expect(looksLikeImage("png", pngHead)).toBe(true);
    expect(looksLikeImage("png", htmlBytes)).toBe(false);
    expect(looksLikeMedia("pdf", pdfHead)).toBe(true);
    expect(looksLikeMedia("pdf", htmlBytes)).toBe(false);
    expect(looksLikeMedia("txt", new Uint8Array([0x00, 0x41]))).toBe(false);
    expect(looksLikeMedia("vtt", new TextEncoder().encode("WEBVTT\n\n"))).toBe(true);
  });
});

describe("canViewMediaObject", () => {
  const visitor = { status: "visitor" as const, isAdmin: false, circleIds: new Set<string>() };
  const pending = { status: "pending" as const, isAdmin: false, circleIds: new Set<string>() };
  const member = { status: "active" as const, isAdmin: false, circleIds: new Set(["c1"]) };
  const admin = { status: "active" as const, isAdmin: true, circleIds: new Set<string>() };
  const deactivatedAdmin = { status: "deactivated" as const, isAdmin: true, circleIds: new Set(["c1"]) };

  test("enforces public, members, circle, and admin scopes", () => {
    expect(canViewMediaObject({ scope: "public", scopeRefId: null }, visitor)).toBe(true);

    expect(canViewMediaObject({ scope: "members", scopeRefId: null }, visitor)).toBe(false);
    expect(canViewMediaObject({ scope: "members", scopeRefId: null }, pending)).toBe(false);
    expect(canViewMediaObject({ scope: "members", scopeRefId: null }, member)).toBe(true);

    expect(canViewMediaObject({ scope: "circle", scopeRefId: "c1" }, member)).toBe(true);
    expect(canViewMediaObject({ scope: "circle", scopeRefId: "c2" }, member)).toBe(false);
    expect(canViewMediaObject({ scope: "circle", scopeRefId: "c2" }, admin)).toBe(true);

    expect(canViewMediaObject({ scope: "admin", scopeRefId: null }, member)).toBe(false);
    expect(canViewMediaObject({ scope: "admin", scopeRefId: null }, admin)).toBe(true);
    expect(canViewMediaObject({ scope: "admin", scopeRefId: null }, deactivatedAdmin)).toBe(false);
  });
});
