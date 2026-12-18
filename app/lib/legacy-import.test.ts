import { describe, expect, test } from "vitest";

import {
  deterministicMediaKey,
  htmlToCleanMarkdown,
  isSafePublicHttpUrl,
  normalizeSumAppExport,
  parseCsvRows,
  parseSqlInsertStatements,
  stripHtmlToText,
  summarizeSumAppImportPlan,
  toPublicAlumniMapNode,
} from "./legacy-import";
import { IMAGE_KEY, MEDIA_KEY } from "./media";

describe("parseSqlInsertStatements", () => {
  test("parses multi-row MySQL and Postgres INSERT statements with escapes, quotes, NULLs and comments", () => {
    const sql = `
      -- Legacy dump header
      /* Block comment before users */
      INSERT INTO \`lume_prod\`.\`users\` (\`id\`, \`email\`, \`display_name\`, \`bio\`, \`active\`) VALUES
        (1, 'Ada@Example.ORG', 'Ada O\\'Connor', '<p>Line 1\\nLine ''2''</p>', true),
        (2, NULL, 'Grace "Amazing" Hopper', '<p>Hi &amp; welcome</p>', false);
      INSERT INTO public.events (id, title, starts_at) VALUES (10, 'Winter Salon', '2024-02-01 18:00:00');
    `;

    const parsed = parseSqlInsertStatements(sql);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      table: "users",
      columns: ["id", "email", "display_name", "bio", "active"],
      rows: [
        [1, "Ada@Example.ORG", "Ada O'Connor", "<p>Line 1\nLine '2'</p>", true],
        [2, null, 'Grace "Amazing" Hopper', "<p>Hi &amp; welcome</p>", false],
      ],
    });
    expect(parsed[1]?.table).toBe("events");
    expect(parsed[1]?.rows).toEqual([[10, "Winter Salon", "2024-02-01 18:00:00"]]);
  });
});

describe("parseCsvRows", () => {
  test("handles UTF-8 BOM, multiline quoted fields, and escaped quotes", () => {
    const csv = `\uFEFFid,name,notes\n1,"Pat ""PJ"" Lee","Line 1\nLine 2"\n2,Sam Patel,Simple note\n`;
    expect(parseCsvRows(csv)).toEqual([
      { id: "1", name: 'Pat "PJ" Lee', notes: "Line 1\nLine 2" },
      { id: "2", name: "Sam Patel", notes: "Simple note" },
    ]);
  });
});

describe("isSafePublicHttpUrl & deterministicMediaKey", () => {
  test("blocks non-HTTP schemes, credentials, and private/metadata IP targets", () => {
    expect(isSafePublicHttpUrl("https://cdn.lumenetwork.org/avatars/ada.jpg")).toBe(
      "https://cdn.lumenetwork.org/avatars/ada.jpg",
    );
    expect(isSafePublicHttpUrl("http://lumenetwork.org/about", { httpsOnly: true })).toBeNull();
    expect(isSafePublicHttpUrl("javascript:alert(1)")).toBeNull();
    expect(isSafePublicHttpUrl("file:///etc/passwd")).toBeNull();
    expect(isSafePublicHttpUrl("https://user:pass@example.org/a.png")).toBeNull();
    expect(isSafePublicHttpUrl("http://127.0.0.1/avatar.png")).toBeNull();
    expect(isSafePublicHttpUrl("https://169.254.169.254/latest/meta-data")).toBeNull();
    expect(isSafePublicHttpUrl("https://192.168.1.5/avatar.png")).toBeNull();
    expect(isSafePublicHttpUrl("http://localhost:8080/test.png")).toBeNull();
  });

  test("produces identical valid UUID-based R2 keys across re-runs", () => {
    const first = deterministicMediaKey("avatar", "lume_sql", "user-42", "JPG");
    const second = deterministicMediaKey("avatar", "lume_sql", "user-42", "jpg");
    const other = deterministicMediaKey("avatar", "lume_sql", "user-43", "jpg");
    expect(first).toBe(second);
    expect(first).not.toBe(other);
    expect(first).toMatch(MEDIA_KEY);
    expect(first).toMatch(IMAGE_KEY);
  });
});

describe("htmlToCleanMarkdown", () => {
  test("converts HTML formatting cleanly", () => {
    expect(htmlToCleanMarkdown("<ul><li>One</li><li><em>Two</em></li></ul>")).toBe("- One\n- *Two*");
  });

  test("decodes entities once, so an escaped entity stays text", () => {
    expect(htmlToCleanMarkdown("<p>Write &amp;lt;b&amp;gt; for bold &amp; more</p>")).toBe(
      "Write &lt;b&gt; for bold & more",
    );
    expect(stripHtmlToText("Caf&#233; &#x2014; &nbsp;open")).toBe("Café — open");
  });

  test("removes markup split to survive a single pass", () => {
    const tricky = "<p>Hi</p><scr<script>x</script>ipt>alert(1)</script><<b>i</b>>";
    expect(htmlToCleanMarkdown(tricky)).not.toMatch(/<\s*script/i);
    expect(stripHtmlToText(tricky)).not.toMatch(/<\s*script/i);
  });

  test("keeps a link's address only if it's a safe public http(s) URL", () => {
    expect(htmlToCleanMarkdown('<a href="javascript:alert(1)">Click me</a>')).toBe("Click me");
    expect(htmlToCleanMarkdown('<a href="https://lumenetwork.org/about">About Lume</a>')).toBe(
      "[About Lume](https://lumenetwork.org/about)",
    );
  });
});

describe("normalizeSumAppExport & toPublicAlumniMapNode", () => {
  test("maps strength labels, deduplicates edges, drops self-loops, and hides private fields in alumni projection", () => {
    const members = parseCsvRows(
      `id,email,name,location,country_code,Practices & Modalities\n` +
        `sa-1,alice@example.org,Alice Walker,"123 Main St, Portland, OR",US,"Immunity to Change; alice@example.org"\n` +
        `sa-2,bob@example.org,Bob Dylan,"London, UK",GB,"Constructive-Developmental"\n`,
    );
    const edges = parseCsvRows(
      `from,to,weight,notes\n` +
        `alice@example.org,sa-2,We connect weekly,Co-facilitated retreat\n` +
        `sa-1,bob@example.org,2,Same learning cohort\n` +
        `sa-1,sa-1,4,Self loop\n`,
    );

    const normalized = normalizeSumAppExport({ members, edges });
    expect(normalized.members).toHaveLength(2);
    expect(normalized.edges).toHaveLength(1);
    expect(normalized.edges[0]).toMatchObject({
      legacyId: "sumapp:sa-1->sa-2",
      sourceMemberLegacyId: "sa-1",
      targetMemberLegacyId: "sa-2",
      strength: 4,
      reason: "Co-facilitated retreat | Same learning cohort",
    });

    const aliceAttrs = normalized.surveyAttributes.filter((a) => a.memberLegacyId === "sa-1");
    expect(aliceAttrs[0]?.answerValues).toEqual(["Immunity to Change"]);

    const summary = summarizeSumAppImportPlan(normalized);
    expect(summary.counts).toEqual({ members: 2, surveyAttributes: 2, edges: 1 });

    // Privacy check (MIG-2): serialized public alumni node never leaks email or street address.
    const publicNode = toPublicAlumniMapNode(
      {
        id: "arch-uuid-1",
        displayName: "Alice Walker",
        firstName: "Alice",
        avatarR2Key: null,
        countryCode: "US",
      },
      aliceAttrs,
    );
    const serialized = JSON.stringify(publicNode);
    expect(serialized).not.toContain("alice@example.org");
    expect(serialized).not.toContain("123 Main St");
    expect(publicNode).toEqual({
      id: "archive:arch-uuid-1",
      displayName: "Alice Walker",
      firstName: "Alice",
      avatarUrl: null,
      countryCode: "US",
      tags: ["Immunity to Change"],
      isAlumni: true,
    });
  });
});
