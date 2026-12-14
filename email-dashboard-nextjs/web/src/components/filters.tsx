import { Suspense } from "react";
import { FilterBar } from "./filter-bar";
import type { FilterKey } from "@/lib/filters";
import type { PageCtx } from "@/lib/page";

export function Filters({ ctx, hide }: { ctx: PageCtx; hide?: FilterKey[] }) {
  return (
    <Suspense fallback={<div className="mb-5 h-10" />}>
      <FilterBar options={ctx.options} bounds={{ min: ctx.bounds.min, max: ctx.bounds.max }} hide={hide}
        period={ctx.period ? { from: ctx.period.from, to: ctx.period.to, prevFrom: ctx.period.prevFrom, prevTo: ctx.period.prevTo } : null} />
    </Suspense>
  );
}
