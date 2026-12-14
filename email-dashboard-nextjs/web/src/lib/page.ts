import "server-only";
import { filtersToParams, parseFilters, resolvePeriod, type FilterKey, type SearchParams } from "./filters";
import { getBounds, getOptions, scopeOf } from "./queries";

/** Everything a dashboard page needs from the URL: filters, the resolved period and query scopes. */
export async function loadPage(searchParams: Promise<SearchParams>, fixed: Partial<Record<FilterKey, string[]>> = {}) {
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const [bounds, options] = await Promise.all([getBounds(), getOptions()]);
  const period = resolvePeriod(filters, bounds.min, bounds.max);
  return {
    filters, bounds, options, period,
    scope: scopeOf(filters, period, false, fixed),
    prevScope: period?.prevFrom ? scopeOf(filters, period, true, fixed) : null,
  };
}

export type PageCtx = Awaited<ReturnType<typeof loadPage>>;

export function safeDecode(v: string): string {
  try { return decodeURIComponent(v); } catch { return v; }
}

/** Link that keeps the current dashboard filters. */
export function linkWith(ctx: PageCtx, href: string): string {
  const qs = filtersToParams(ctx.filters).toString();
  return qs ? `${href}?${qs}` : href;
}
