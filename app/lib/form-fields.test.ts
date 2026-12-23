import { describe, expect, test } from "vitest";
import { z } from "zod";

import { isChecked, parseFields, readMultiline, readText, readTexts } from "./form-fields";


function form(...entries: [string, string | File][]) {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

describe("reading form fields", () => {
  test("trims text, and reads a missing field or a file as empty", () => {
    const data = form(["name", "  Ada "], ["photo", new File([], "a.png")]);
    expect(readText(data, "name")).toBe("Ada");
    expect(readText(data, "photo")).toBe("");
    expect(readText(data, "missing")).toBe("");
  });

  test("gives a textarea's line breaks back as the page counted them", () => {
    expect(readMultiline(form(["bio", "One\r\n\r\nTwo\r\n"]), "bio")).toBe("One\n\nTwo");
  });

  test("keeps repeated fields in order, blanks included, so paired fields line up", () => {
    expect(readTexts(form(["url", " a "], ["url", ""], ["url", "c"]), "url")).toEqual(["a", "", "c"]);
  });

  test("reads a ticked checkbox", () => {
    expect(isChecked(form(["agree", "on"]), "agree")).toBe(true);
    expect(isChecked(form(), "agree")).toBe(false);
  });
});

describe("parseFields", () => {
  const schema = z.object({ name: z.string().min(2, "Too short.").regex(/^[a-z]+$/, "Letters only."), age: z.coerce.number() });

  test("gives the parsed values", () => {
    expect(parseFields(schema, { name: "ada", age: "36" })).toEqual({ ok: true, value: { name: "ada", age: 36 } });
  });

  test("gives each field its first problem", () => {
    expect(parseFields(schema, { name: "1", age: "36" })).toEqual({ ok: false, errors: { name: "Too short." } });
  });
});
