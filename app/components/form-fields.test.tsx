import { describe, expect, test } from "vitest";

import { renderHtml } from "~/lib/test-render";
import { Labelled } from "./form-fields";

const nameField = (error?: string) =>
  renderHtml(
    <Labelled label="Name" error={error}>
      {(control) => <input {...control} name="name" />}
    </Labelled>,
  );

describe("Labelled", () => {
  test("points the control at what's wrong with it", () => {
    const html = nameField("Enter a name.");
    const [, id] = /aria-describedby="([^"]+)"/.exec(html) ?? [];
    expect(html).toContain('aria-invalid="true"');
    expect(html).toMatch(new RegExp(`<span id="${id}"[^>]*>Enter a name.</span>`));
  });

  test("says nothing is wrong when nothing is", () => {
    expect(nameField()).not.toContain("aria-");
  });
});
