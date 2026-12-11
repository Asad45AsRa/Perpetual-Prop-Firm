"use client";

import { cn } from "@/lib/utils";
import { heroStats, statText, usePublicStats } from "@/lib/publicStats";

/** Hero figures from the backend (GET /stats); "—" while loading or when there is no data yet. */
export function HeroStats() {
  const { data } = usePublicStats();
  const stats = heroStats(data);
  const rows = [stats.slice(0, 3), stats.slice(3)];
  return (
    <div className="mt-[47px] w-full md:w-fit">
      {rows.map((row, i) => (
        <dl key={i} className={cn("grid grid-cols-3 md:flex", i > 0 && "mt-[25px] border-t border-line pt-[25px]")}>
          {row.map((s, j) => (
            <div key={s.label} className={cn(j > 0 && "border-l border-line pl-3 md:pl-[44px]", j < row.length - 1 && "pr-2 md:pr-[45px]")}>
              <dt className="text-[26px] leading-none text-gold-accent">{s.parts ? statText(s.parts) : "—"}</dt>
              <dd className="mt-[11px] text-[12px] leading-none text-muted">{s.label}</dd>
            </div>
          ))}
        </dl>
      ))}
    </div>
  );
}
