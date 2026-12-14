import { describe, expect, it } from "vitest";
import { change, withRates } from "./metrics";
import { fmtPct } from "./format";

describe("metrics", () => {
  it("calculates rates on Sent from summed counts", () => {
    const r = withRates({ sends: 2, sent: 10000, delivered: 9800, opens: 3000, clicks: 60, unsubs: 20, bounces: 200, abuses: 3 });
    expect(r.openRate).toBeCloseTo(0.3);
    expect(r.clickRate).toBeCloseTo(0.006);
    expect(r.ctor).toBeCloseTo(0.02);
    expect(r.bounceRate).toBeCloseTo(0.02);
    expect(r.abuseRate).toBeCloseTo(0.0003);
    expect(r.deliveryRate).toBeCloseTo(0.98);
  });

  it("returns null instead of dividing by zero", () => {
    const r = withRates({ sends: 0, sent: 0, delivered: 0, opens: 0, clicks: 0, unsubs: 0, bounces: 0, abuses: 0 });
    expect(r.openRate).toBeNull();
    expect(r.ctor).toBeNull();
    expect(change(5, 0)).toBeNull();
    expect(change(12, 10)).toBeCloseTo(0.2);
  });

  it("formats small rates with enough decimals", () => {
    expect(fmtPct(0.3165)).toBe("31.65%");
    expect(fmtPct(0.0004)).toBe("0.040%");
    expect(fmtPct(null)).toBe("–");
  });
});
