import { expect, test } from "@playwright/test";

import { localAccounts } from "./accounts";

/** Uploading a picture and getting it back, through the Worker and its file storage. */
test.describe("uploaded pictures in workerd", () => {
  const { sql, address, addMember, signIn, cleanUp } = localAccounts();
  const email = address("media");
  let userId = "";

  test.beforeAll(async () => {
    userId = await addMember(email, "Mia", "Media");
  });

  test.afterAll(async () => {
    await sql`delete from public.media_objects where uploader_id = ${userId}`;
    await cleanUp();
  });

  test("a member gets their picture back under its own name, and a visitor gets a 404", async ({ context, playwright, baseURL }) => {
    await signIn(context.request, email);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const upload = await context.request.post("/upload/photo", {
      multipart: { file: { name: "ロゴ.png", mimeType: "image/png", buffer: png } },
    });
    const { url } = (await upload.json()) as { url: string };

    const picture = await context.request.get(url);
    expect(picture.status()).toBe(200);
    expect(await picture.body()).toEqual(png);
    expect(picture.headers()["content-type"]).toBe("image/png");
    expect(picture.headers()["content-disposition"]).toBe(`inline; filename*=UTF-8''${encodeURIComponent("ロゴ.png")}`);

    const visitor = await playwright.request.newContext({ baseURL });
    expect((await visitor.get(url)).status()).toBe(404);
    await visitor.dispose();
  });
});
