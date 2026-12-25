"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Panel, PanelTitle, tabChip } from "@/components/affiliate-dashboard/Panel";
import { AccountSelect } from "./AccountSelect";
import { PNL_RANGES, type PnlRange } from "./data";
import { lifetimeStats, useAccountsPerformance, useMyPayouts } from "./performanceData";
import { accountsInGroup, GROUP_OPTIONS, useAccounts } from "./traderApi";

const GROUP_SUBTITLE: Record<string, string> = { all: "All accounts", challenge: "Challenge phase accounts", funded: "All funded accounts", inactive: "Breached, passed and closed accounts" };

/** Figma "Lifetime stats": funded-account select, range chips, 8 stat tiles (Win rate gets the gold underline). */
/** `wide` = Payouts page layout: no account picker, all 8 tiles on one row on desktop (Figma). */
export function LifetimeStats({ wide }: { wide?: boolean } = {}) {
  const [account, setAccount] = useState("all");
  const [range, setRange] = useState<PnlRange>("All");
  // Account group (no demo); the Payouts page (`wide`) always shows funded accounts
  const accounts = useAccounts().data ?? [];
  const group = wide ? "funded" : account;
  const selected = accountsInGroup(accounts, group);
  const { perf, trades } = useAccountsPerformance(accountsInGroup(accounts, "all").map((a) => a.id));
  const payouts = useMyPayouts().data ?? [];
  const stats = lifetimeStats(selected, perf, trades, payouts, range);

  return (
    <Panel className="px-[16px] pb-[16px] pt-[16.7px]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <PanelTitle>Lifetime stats</PanelTitle>
          <p className="mt-[2px] text-[12px] leading-[1.3] text-white/50">{GROUP_SUBTITLE[group]}</p>
          {!wide && <AccountSelect id="lifetime-account" value={account} onChange={setAccount} options={GROUP_OPTIONS} className="mt-[8px]" />}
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
                s.tone === "green" ? "text-[#1CB779]" : s.tone === "red" ? "text-[#E14040]" : "text-white",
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
