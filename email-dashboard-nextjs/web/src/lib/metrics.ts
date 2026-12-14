// Every metric is defined here once. Rates are calculated on Sent, like the sheet,
// always from summed counts (never an average of percentages).

export type Totals = {
  sends: number;
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  unsubs: number;
  bounces: number;
  abuses: number;
};

export type WithRates = Totals & {
  openRate: number | null;
  clickRate: number | null;
  ctor: number | null;
  unsubRate: number | null;
  bounceRate: number | null;
  abuseRate: number | null;
  deliveryRate: number | null;
};

export const EMPTY: Totals = { sends: 0, sent: 0, delivered: 0, opens: 0, clicks: 0, unsubs: 0, bounces: 0, abuses: 0 };

/** SQL select list producing the Totals columns. */
export const SUMS = `count(*)::int AS sends,
  coalesce(sum(sent), 0)::bigint AS sent, coalesce(sum(delivered), 0)::bigint AS delivered,
  coalesce(sum(opens), 0)::bigint AS opens, coalesce(sum(clicks), 0)::bigint AS clicks,
  coalesce(sum(unsubs), 0)::bigint AS unsubs, coalesce(sum(bounces), 0)::bigint AS bounces,
  coalesce(sum(abuses), 0)::bigint AS abuses`;

const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export function withRates<T extends Totals>(t: T): T & WithRates {
  return {
    ...t,
    openRate: ratio(t.opens, t.sent),
    clickRate: ratio(t.clicks, t.sent),
    ctor: ratio(t.clicks, t.opens),
    unsubRate: ratio(t.unsubs, t.sent),
    bounceRate: ratio(t.bounces, t.sent),
    abuseRate: ratio(t.abuses, t.sent),
    deliveryRate: ratio(t.delivered, t.sent),
  };
}

export type MetricKey = keyof WithRates;

export const METRICS: Record<MetricKey, { label: string; kind: "count" | "rate"; better: "up" | "down"; help: string }> = {
  sends: { label: "Sends", kind: "count", better: "up", help: "Number of individual sends (rows in the sheet)" },
  sent: { label: "Sent", kind: "count", better: "up", help: "Emails sent" },
  delivered: { label: "Delivered", kind: "count", better: "up", help: "Sent − Bounce" },
  opens: { label: "Opens", kind: "count", better: "up", help: "Opens reported by the sending platform" },
  clicks: { label: "Clicks", kind: "count", better: "up", help: "Clicks reported by the sending platform" },
  unsubs: { label: "Unsubs", kind: "count", better: "down", help: "Unsubscribes" },
  bounces: { label: "Bounces", kind: "count", better: "down", help: "Bounced emails" },
  abuses: { label: "Abuses", kind: "count", better: "down", help: "Spam / abuse complaints" },
  openRate: { label: "Open %", kind: "rate", better: "up", help: "Opens ÷ Sent" },
  clickRate: { label: "Click %", kind: "rate", better: "up", help: "Clicks ÷ Sent" },
  ctor: { label: "Click-to-open %", kind: "rate", better: "up", help: "Clicks ÷ Opens" },
  unsubRate: { label: "Unsub %", kind: "rate", better: "down", help: "Unsubs ÷ Sent" },
  bounceRate: { label: "Bounce %", kind: "rate", better: "down", help: "Bounces ÷ Sent" },
  abuseRate: { label: "Abuse %", kind: "rate", better: "down", help: "Abuses ÷ Sent" },
  deliveryRate: { label: "Delivery %", kind: "rate", better: "up", help: "Delivered ÷ Sent" },
};

/** Relative change between two values (null when there is no base). */
export function change(cur: number | null, prev: number | null): number | null {
  if (cur == null || prev == null || prev === 0) return null;
  return (cur - prev) / Math.abs(prev);
}

export function thresholds() {
  return {
    bounce: Number(process.env.ALERT_BOUNCE_RATE ?? 0.02),
    abuse: Number(process.env.ALERT_ABUSE_RATE ?? 0.001),
    unsub: Number(process.env.ALERT_UNSUB_RATE ?? 0.005),
  };
}
