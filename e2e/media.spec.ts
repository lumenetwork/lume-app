import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";
import { localSupabase, signInWithLink } from "./local-supabase";

/** Uploading a picture and getting it back, through the Worker and its file storage. */
test.describe("uploaded pictures in workerd", () => {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const admin = localSupabase();
  const email = `e2e-media-${Date.now()}@example.org`;
  let userId: string;

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
    await sql`insert into public.profiles (id, email, display_name, status) values (${userId}, ${email}, 'Mia Media', 'active')`;
  });

  test.afterAll(async () => {
    await sql`delete from public.media_objects where uploader_id = ${userId}`;
    await sql`delete from public.auth_events where user_id = ${userId}`;
    await admin.auth.admin.deleteUser(userId);
    await sql.end();
  });

  test("a member gets their picture back under its own name, and a visitor gets a 404", async ({ context, playwright, baseURL }) => {
    await signInWithLink(admin, context.request, email);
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
