import { describe, expect, test } from "vitest";

import { addDays, addMonths, monthDays, monthGrid, parseDate, parseLayout, viewRange } from "./calendar";

describe("calendar dates", () => {
  test("accept only real dates and known layouts from the URL", () => {
    expect(parseDate("2027-03-17")).toBe("2027-03-17");
    expect(parseDate("2027-02-29")).toBeNull();
    expect(parseDate("2027-3-17")).toBeNull();
    expect(parseDate(null)).toBeNull();
    expect(parseLayout("month")).toBe("month");
    expect(parseLayout("3day")).toBe("list");
    expect(parseLayout("week")).toBe("list");
  });

  test("step across month and year ends", () => {
    expect(addDays("2027-02-27", 3)).toBe("2027-03-02");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-01");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-01");
  });
});

describe("monthGrid", () => {
  test("fills whole weeks, Sunday first, with the months either side", () => {
    // March 2027 starts on a Monday and ends on a Wednesday.
    const weeks = monthGrid("2027-03-17");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]![0]).toEqual({ date: "2027-02-28", inMonth: false });
    expect(weeks[0]![1]).toEqual({ date: "2027-03-01", inMonth: true });
    expect(weeks[4]![3]).toEqual({ date: "2027-03-31", inMonth: true });
    expect(weeks[4]![6]).toEqual({ date: "2027-04-03", inMonth: false });
    expect(weeks.flat().filter((day) => day.inMonth)).toHaveLength(31);
  });

  test("has four rows for a February that starts on Sunday and six for a long, late-starting month", () => {
    expect(monthGrid("2026-02-01")).toHaveLength(4);
    // May 2027 starts on a Saturday.
    expect(monthGrid("2027-05-01")).toHaveLength(6);
  });

  test("tells the loader which days the Monthly view covers", () => {
    expect(monthDays("2027-03-17")).toEqual({ first: "2027-02-28", last: "2027-04-03" });
  });

  test("turn a view's days into instants in the viewer's zone, across a clock change", () => {
    // Toronto moves to daylight time on 14 March 2027.
    expect(viewRange({ first: "2027-03-13", last: "2027-03-15" }, "America/Toronto")).toEqual({
      from: new Date("2027-03-13T05:00:00Z"),
      to: new Date("2027-03-16T04:00:00Z"),
    });
    // Santiago's clocks skip from midnight to 1 AM on 5 September 2027.
    expect(viewRange({ first: "2027-09-05", last: "2027-09-05" }, "America/Santiago").from).toEqual(
      new Date("2027-09-05T04:00:00Z"),
    );
  });
});
