import { describe, expect, test } from "vitest";

import { parseContactLinkFields, readContactLinks } from "./contact-links";

function form(...rows: [kind: string, label: string, url: string][]) {
  const data = new FormData();
  for (const [kind, label, url] of rows) {
    data.append("contactLinkKind", kind);
    data.append("contactLinkLabel", label);
    data.append("contactLinkUrl", url);
  }
  return data;
}

describe("contact links", () => {
  test("a form's rows keep their own kind and label, skipping rows with no address", () => {
    expect(
      parseContactLinkFields(form(["website", "", ""], ["linkedin", "", "https://linkedin.com/in/ada"], ["x", "Blog", "http://ada.example"])),
    ).toEqual([
      { kind: "linkedin", label: "LinkedIn", url: "https://linkedin.com/in/ada" },
      { kind: "other", label: "Blog", url: "http://ada.example/" },
    ]);
  });

  test("a form with an unsafe address is refused whole", () => {
    expect(parseContactLinkFields(form(["website", "", "https://ok.example"], ["website", "", "javascript:alert(1)"]))).toBeNull();
  });

  test("stored links that aren't safe or aren't links are left out", () => {
    expect(readContactLinks([null, "x", { url: "javascript:alert(1)" }, { kind: "website", url: "https://ok.example/" }])).toEqual([
      { kind: "website", label: "Website", url: "https://ok.example/" },
    ]);
    expect(readContactLinks("[]")).toEqual([]);
  });
});
