import { describe, expect, test } from "vitest";

import { readImageUpload, readMediaUpload } from "./image-upload.server";

function fileRequest(file: File, method = "POST"): Request {
  const form = new FormData();
  form.append("file", file);
  return new Request("https://lumenetwork.org/upload", { method, body: form });
}

describe("readImageUpload / readMediaUpload", () => {
  test("accepts valid PNG image", async () => {
    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01])],
      "avatar.png",
      { type: "image/png" },
    );
    const res = await readImageUpload(fileRequest(png));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ext).toBe("png");
      expect(res.contentType).toBe("image/png");
    }
  });

  test("rejects SVG and spoofed PNG bytes", async () => {
    const svg = new File(["<svg/>"], "icon.svg", { type: "image/svg+xml" });
    const spoof = new File(["not-a-png"], "fake.png", { type: "image/png" });

    const svgRes = await readImageUpload(fileRequest(svg));
    expect(svgRes.ok).toBe(false);
    if (!svgRes.ok) expect(svgRes.status).toBe(400);

    const spoofRes = await readImageUpload(fileRequest(spoof));
    expect(spoofRes.ok).toBe(false);
    if (!spoofRes.ok) expect(spoofRes.status).toBe(400);
  });

  test("accepts PDF in readMediaUpload and rejects in readImageUpload", async () => {
    const pdf = new File(["%PDF-1.7\n..."], "paper.pdf", { type: "application/pdf" });
    const imgRes = await readImageUpload(fileRequest(pdf));
    expect(imgRes.ok).toBe(false);

    const docRes = await readMediaUpload(fileRequest(pdf));
    expect(docRes.ok).toBe(true);
    if (docRes.ok) expect(docRes.contentType).toBe("application/pdf");
  });
});
