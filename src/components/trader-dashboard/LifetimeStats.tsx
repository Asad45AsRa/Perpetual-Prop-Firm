"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Panel, PanelTitle, tabChip } from "@/components/affiliate-dashboard/Panel";
import { AccountSelect } from "./AccountSelect";
import { PNL_RANGES, type PnlRange } from "./data";
import { lifetimeStats, useAccountsPerformance, useMyPayouts } from "./performanceData";
import { useAccounts } from "./traderApi";

/** Figma "Lifetime stats": funded-account select, range chips, 8 stat tiles (Win rate gets the gold underline). */
/** `wide` = Payouts page layout: no account picker, all 8 tiles on one row on desktop (Figma). */
export function LifetimeStats({ wide }: { wide?: boolean } = {}) {
  const [account, setAccount] = useState("all");
  const [range, setRange] = useState<PnlRange>("All");
  // Funded accounts (Figma "All funded accounts"); a trader without one yet sees all their accounts instead
  const accounts = useAccounts().data ?? [];
  const funded = accounts.filter((a) => a.stage === "FUNDED");
  const pool = funded.length ? funded : accounts;
  const options = [{ value: "all", label: "All" }, ...pool.map((a) => ({ value: a.id, label: `#PE-${a.id.slice(-4).toUpperCase()}` }))];
  const selected = account === "all" ? pool : pool.filter((a) => a.id === account);
  const { perf, trades } = useAccountsPerformance(pool.map((a) => a.id));
  const payouts = useMyPayouts().data ?? [];
  const stats = lifetimeStats(selected, perf, trades, payouts, range);

  return (
    <Panel className="px-[16px] pb-[16px] pt-[16.7px]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <PanelTitle>Lifetime stats</PanelTitle>
          <p className="mt-[2px] text-[12px] leading-[1.3] text-white/50">{funded.length || !accounts.length ? "All funded accounts" : "All accounts (no funded account yet)"}</p>
          {!wide && <AccountSelect id="lifetime-account" value={account} onChange={setAccount} options={options} className="mt-[8px]" />}
        </div>
        <div role="tablist" aria-label="Range" className="flex gap-[9px]">
          {PNL_RANGES.map((r) => (
            <button key={r} role="tab" type="button" aria-selected={range === r} onClick={() => setRange(r)} className={tabChip(range === r)}>
              {r}
            </button>
          ))}
        </div>
      </div>

      <dl className={cn("mt-[18px] grid grid-cols-2 gap-[8px]", wide ? "sm:grid-cols-4 xl:grid-cols-8" : "sm:grid-cols-3")}>
        {stats.map((s) => (
          <div
            key={s.label}
            className={cn(
              // Figma: gold bottom rule on every tile.
              "border-[0.7px] border-b-[1.5px] border-white/[0.06] border-b-gold-accent bg-white/[0.03] px-[12px] py-[12px]",
            )}
          >
            <dt className="text-[9px] uppercase leading-[1.2] tracking-[0.05em] text-white/40">{s.label}</dt>
            <dd
              className={cn(
                "mt-[6px] text-[16px] leading-[1.2]",
                s.tone === "green" ? "text-[#47a847]" : s.tone === "red" ? "text-[#E5484D]" : "text-white",
              )}
            >
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
