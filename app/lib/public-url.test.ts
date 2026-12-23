import { describe, expect, test } from "vitest";

import { safePublicUrl } from "./public-url";

describe("safePublicUrl", () => {
  test("blocks non-HTTP schemes, credentials, and private/metadata IP targets", () => {
    expect(safePublicUrl("https://cdn.lumenetwork.org/avatars/ada.jpg")).toBe(
      "https://cdn.lumenetwork.org/avatars/ada.jpg",
    );
    expect(safePublicUrl("http://lumenetwork.org/about", { httpsOnly: true })).toBeNull();
    expect(safePublicUrl("javascript:alert(1)")).toBeNull();
    expect(safePublicUrl("file:///etc/passwd")).toBeNull();
    expect(safePublicUrl("https://user:pass@example.org/a.png")).toBeNull();
    expect(safePublicUrl("http://127.0.0.1/avatar.png")).toBeNull();
    expect(safePublicUrl("https://169.254.169.254/latest/meta-data")).toBeNull();
    expect(safePublicUrl("https://192.168.1.5/avatar.png")).toBeNull();
    expect(safePublicUrl("http://localhost:8080/test.png")).toBeNull();
  });
});
