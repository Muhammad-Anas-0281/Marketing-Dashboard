// Table column definitions. Kept out of the client table component so server pages can import
// the arrays themselves (a "use client" module only hands server code references, not values).

export type Column = {
  key: string;
  label: string;
  format?: "int" | "pct" | "date" | "text" | "compact";
  /** draw a bar behind counts */
  bar?: boolean;
  /** colour rates: "good" = higher is better (green), "bad" = higher is worse (red) */
  heat?: "good" | "bad";
  /** turn the cell into a link: base + encoded value of `linkKey` (default: this column) */
  link?: { base: string; key?: string; keepFilters?: boolean };
  wrap?: boolean;
};

/** The standard metric columns used by most tables. */
export const METRIC_COLUMNS: Column[] = [
  { key: "sends", label: "Sends", format: "int" },
  { key: "sent", label: "Sent", format: "int", bar: true },
  { key: "delivered", label: "Delivered", format: "int" },
  { key: "opens", label: "Opens", format: "int" },
  { key: "openRate", label: "Open %", format: "pct", heat: "good" },
  { key: "clicks", label: "Clicks", format: "int" },
  { key: "clickRate", label: "Click %", format: "pct", heat: "good" },
  { key: "ctor", label: "CTOR", format: "pct" },
  { key: "unsubs", label: "Unsubs", format: "int" },
  { key: "unsubRate", label: "Unsub %", format: "pct", heat: "bad" },
  { key: "bounces", label: "Bounces", format: "int" },
  { key: "bounceRate", label: "Bounce %", format: "pct", heat: "bad" },
  { key: "abuses", label: "Abuses", format: "int" },
  { key: "abuseRate", label: "Abuse %", format: "pct", heat: "bad" },
];

export const COMPACT_METRIC_COLUMNS: Column[] = METRIC_COLUMNS.filter((c) =>
  ["sends", "sent", "openRate", "clickRate", "ctor", "unsubRate", "bounceRate", "abuseRate"].includes(c.key));
