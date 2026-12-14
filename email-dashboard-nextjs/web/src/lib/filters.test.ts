import { describe, expect, it } from "vitest";
import { addDays, daysBetween, filtersToParams, parseFilters, resolvePeriod } from "./filters";

describe("filters", () => {
  it("parses the URL and ignores bad values", () => {
    const f = parseFilters({ range: "bogus", client: ["A", "B"], campaign: "X", from: "not-a-date" });
    expect(f.range).toBe("30d");
    expect(f.client).toEqual(["A", "B"]);
    expect(f.campaign).toEqual(["X"]);
    expect(f.from).toBeUndefined();
  });

  it("round-trips through URL params", () => {
    const f = parseFilters({ range: "custom", from: "2026-09-01", to: "2026-09-10", domain: ["d1.com", "d2.com"] });
    const back = parseFilters(Object.fromEntries([...new Set(filtersToParams(f).keys())].map((k) => {
      const all = filtersToParams(f).getAll(k);
      return [k, all.length > 1 ? all : all[0]];
    })));
    expect(back).toEqual(f);
  });

  it("does date arithmetic without time-zone shifts", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-09-01", "2026-09-30")).toBe(29);
  });

  it("anchors ranges on the latest data date with a previous period of equal length", () => {
    const p = resolvePeriod(parseFilters({ range: "7d" }), "2026-08-01", "2026-09-30")!;
    expect(p).toMatchObject({ from: "2026-09-24", to: "2026-09-30", prevFrom: "2026-09-17", prevTo: "2026-09-23" });
    const m = resolvePeriod(parseFilters({ range: "mtd" }), "2026-08-01", "2026-09-15")!;
    expect(m).toMatchObject({ from: "2026-09-01", to: "2026-09-15", prevFrom: "2026-08-17", prevTo: "2026-08-31" });
    const pm = resolvePeriod(parseFilters({ range: "pm" }), "2026-08-01", "2026-09-15")!;
    expect(pm).toMatchObject({ from: "2026-08-01", to: "2026-08-31", prevFrom: null });
  });

  it("has no previous period for all data or when it would start before the data", () => {
    expect(resolvePeriod(parseFilters({ range: "all" }), "2026-09-01", "2026-09-30")!.prevFrom).toBeNull();
    expect(resolvePeriod(parseFilters({ range: "30d" }), "2026-09-10", "2026-09-30")!.prevFrom).toBeNull();
    expect(resolvePeriod(parseFilters({}), null, null)).toBeNull();
  });
});
