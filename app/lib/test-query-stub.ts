import type { Db } from "./db.server";

export type RecordedQuery = { sql: string; values: unknown[] };

const FRAGMENT = Symbol("fragment");
type Fragment = { [FRAGMENT]: RecordedQuery };
const asFragment = (value: unknown) =>
  typeof value === "object" && value !== null && FRAGMENT in value ? (value as Fragment)[FRAGMENT] : null;

/**
 * A stand-in for the `sql` tag, for tests that check which queries run and in what order. Each
 * query is recorded when it's awaited, with `?` for each value, and answered from `responses` in
 * order, then with no rows. As in postgres.js, a query used as another's value is a fragment of it:
 * it's written into the outer query and never runs by itself. `begin` runs its work on the same
 * stub. Prefer a database test when what matters is the rows (`test-db.ts`).
 */
export function createQueryStub(responses: unknown[][] = []): { db: Db; queries: RecordedQuery[] } {
  const queries: RecordedQuery[] = [];

  function tag(strings: TemplateStringsArray | string, ...inputs: unknown[]) {
    // `sql("name")` is an identifier.
    if (typeof strings === "string") return { [FRAGMENT]: { sql: strings, values: [] } };
    const values: unknown[] = [];
    const sql = strings
      .map((text, i) => {
        if (i >= inputs.length) return text;
        const fragment = asFragment(inputs[i]);
        values.push(...(fragment ? fragment.values : [inputs[i]]));
        return text + (fragment ? fragment.sql : "?");
      })
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    const query = { sql, values };
    return {
      [FRAGMENT]: query,
      then(resolve: (rows: unknown[]) => unknown, reject: (error: unknown) => unknown) {
        queries.push(query);
        return Promise.resolve(responses[queries.length - 1] ?? []).then(resolve, reject);
      },
    };
  }

  const db = Object.assign(tag, {
    begin: async (work: (tx: Db) => Promise<unknown>) => work(db),
  }) as unknown as Db;
  return { db, queries };
}
