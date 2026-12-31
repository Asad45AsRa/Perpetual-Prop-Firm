"use client";

import { useState } from "react";
import { CAPPED_SCROLL, useCapToRows } from "@/lib/useCapToRows";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Plus } from "lucide-react";
import { useQueries } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/components/affiliate-dashboard/data";
import { usePublicStats } from "@/lib/publicStats";
import { accountNo } from "@/components/terminal/tradingApi";
import { Panel, PanelTitle, tabChip } from "@/components/affiliate-dashboard/Panel";
import { TRADER_BASE, type AccountStage, type Gauge } from "./data";
import { isActiveAccount, isDemoAccount, useAccountRisk, useAccounts, type AccountRisk, type TradingAccount } from "./traderApi";

const TOTAL_ICONS = {
  allocation: "/images/trader-dashboard/total-allocation.svg",
  funded: "/images/trader-dashboard/total-funded.svg",
  daily: "/images/trader-dashboard/total-daily-pnl.svg",
  max: "/images/trader-dashboard/total-max-funding.svg",
} as const;

const STAGE_CHIP: Record<AccountStage, string> = {
  "Challenge Phase": "border-l-[1.5px] border-[#3253F5] bg-[#3253F5]/[0.14] text-[#3253F5]",
  "Funded Stage": "border-l-[1.5px] border-[#1CB75A] bg-[#1CB75A]/[0.12] text-[#1CB75A]",
  Breached: "border-l-[1.5px] border-[#E14040] bg-[#E14040]/[0.12] text-[#E14040]",
  Demo: "border-l-[1.5px] border-gold-accent bg-gold-accent/[0.15] text-[#C9B27A]",
};

/** Stage chip (Figma): also used by the account switchers on the account page and in the terminal. */
export function StageChip({ stage, label = stage, className }: { stage: AccountStage; label?: string; className?: string }) {
  return <span className={cn("inline-flex h-[20px] items-center px-[8px] text-[10px] leading-none", STAGE_CHIP[stage], className)}>{label}</span>;
}

/** Small progress ring with the % inside; red once a drawdown limit is fully used. */
// Figma rule colours: daily = blue, max = red, target = green.
const RING_COLOR: Record<string, string> = { "Daily DD": "#3253F5", "Max DD": "#E14040", "Profit Target": "#1CB75A" };

function Ring({ gauge }: { gauge: Gauge }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const color = RING_COLOR[gauge.label] ?? "#99804A";
  // A 0% ring still shows a short tick in the rule colour (Figma).
  const dash = Math.max((Math.min(gauge.value, 100) / 100) * c, 3);
  return (
    <div className="flex items-center gap-[6px] 2xl:gap-[8px]" role="img" aria-label={`${gauge.label} ${gauge.value}%`}>
      <span className="relative h-[38px] w-[38px] shrink-0 sm:h-[40px] sm:w-[40px] 2xl:h-[46px] 2xl:w-[46px]">
        <svg viewBox="0 0 46 46" aria-hidden className="h-full w-full -rotate-90">
          <circle cx="23" cy="23" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
          <circle cx="23" cy="23" r={r} fill="none" stroke={color} strokeWidth="4" strokeDasharray={`${dash} ${c}`} />
        </svg>
        <span aria-hidden className="absolute inset-0 flex items-center justify-center text-[10px] text-white 2xl:text-[11px]">
          {gauge.text ?? `${gauge.value}%`}
        </span>
      </span>
      <span className="whitespace-nowrap text-[10px] leading-[1.2] text-white/50 2xl:text-[11px]">{gauge.label}</span>
    </div>
  );
}

const stageOf = (a: TradingAccount): AccountStage =>
  // A breached funded account is stored as DISABLED (a breached challenge as BREACHED)
  ["BREACHED", "DISABLED", "CLOSURE_PENDING"].includes(a.status) ? "Breached" : isDemoAccount(a) ? "Demo" : a.stage === "FUNDED" ? "Funded Stage" : "Challenge Phase";

const usd = (n: number) => formatUsd(Math.round(n));
// Summary tiles: whole dollars so the full value fits the narrow box
const whole = (n: number) => Math.round(n).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const sizeLabel = (n: number) => (n >= 1000 ? `$${Math.round(n / 1000)}K` : usd(n));

function AccountRow({ a }: { a: TradingAccount }) {
  const { data: risk } = useAccountRisk(a.id);
  const stage = stageOf(a);
  const pct = (v?: string) => Math.round(Number(v ?? 0));
  // Ring = share of the rule used (a 10% target with 1% made fills 10%); centre = that amount as % of the account (1%).
  // Without the rule size (older API) the centre falls back to the share.
  const gauge = (label: string, used?: string, rate?: string): Gauge => {
    const u = Math.min(100, Math.max(0, Number(used ?? 0)));
    const r = Number(rate ?? 0);
    return { label, value: pct(used), ...(r > 0 ? { text: `${+((u * r) / 100).toFixed(2)}%` } : {}) };
  };
  const gauges: Gauge[] = [
    gauge("Daily DD", risk?.usage.dailyUsedPct, risk?.dailyLoss.ratePct),
    gauge("Max DD", risk?.usage.staticUsedPct, risk?.staticDrawdown?.ratePct),
    ...(risk?.profitTarget.enabled ? [gauge("Profit Target", risk.profitTarget.progressPct, risk.profitTarget.ratePct)] : []),
  ];
  return (
    <li className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-3 border-[0.7px] border-white/[0.06] bg-white/[0.03] px-[12px] py-[12px]">
      <div className="min-w-0 max-sm:pr-[40px] sm:min-w-[110px] sm:flex-1">
        {/* The backend has no account number yet: plan + short id keep rows apart. */}
        <p className="text-[14px] leading-[1.3] text-white">
          {a.plan.name} <span className="text-white/40">#{accountNo(a)}</span>
        </p>
        <p className="mt-[2px] text-[11px] leading-[1.3] text-white/40">
          {sizeLabel(Number(a.startingBalance))} · Balance {usd(Number(a.balance))}
        </p>
        <span className="mt-[6px] flex flex-wrap gap-[6px]">
          <span className={cn("inline-flex h-[20px] items-center px-[8px] text-[10px] leading-none", STAGE_CHIP[stage])}>{stage}</span>
          {a.payoutPhase && <span className="inline-flex h-[20px] items-center border-l-[1.5px] border-gold-accent bg-gold-accent/15 px-[8px] text-[10px] leading-none text-[#C9B27A]">Payout in progress</span>}
        </span>
      </div>
      {/* Phones (Figma mobile): rings on one row under the name, arrow pinned top-right.
          From sm the rings stay in front of the name on one line; the name block shrinks (its text wraps) instead. */}
      <div className="flex items-center gap-[10px] max-sm:basis-full sm:ml-auto sm:shrink-0 2xl:gap-[12px]">
        <div className="flex items-center gap-[10px] max-sm:w-full 2xl:gap-[12px]">
          {gauges.map((g) => (
            <Ring key={g.label} gauge={g} />
          ))}
        </div>
        <Link
          href="/terminal"
          aria-label={`Open ${a.plan.name} in the terminal`}
          // Same saved pick the terminal reads (useTabState "account"), so this account opens there
          onClick={() => sessionStorage.setItem("perpeye.tab.account", a.id)}
          className="flex h-[30px] w-[30px] shrink-0 max-sm:absolute max-sm:right-[12px] max-sm:top-[12px] items-center justify-center border-[0.57px] border-white/[0.06] bg-white/[0.06] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        >
          <ArrowUpRight aria-hidden className="h-[15px] w-[15px]" />
        </Link>
      </div>
    </li>
  );
}

/** Read-only record of a passed challenge. The account itself stays under "Active" in the funded stage. */
function ChallengeHistoryRow({ a }: { a: TradingAccount }) {
  if (!a.challengeHistory) return null;
  const passedOn = new Date(a.challengeHistory.passedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return (
    <li className="border-[0.7px] border-white/[0.06] bg-white/[0.03] px-[12px] py-[12px]">
      <p className="text-[14px] leading-[1.3] text-white">
        {a.plan.name} <span className="text-white/40">#{accountNo(a)}</span>
      </p>
      <p className="mt-[2px] text-[11px] leading-[1.3] text-white/40">
        {sizeLabel(Number(a.startingBalance))} · Final balance {usd(Number(a.challengeHistory.finalBalance))} · Passed {passedOn}
      </p>
      <span className="mt-[6px] flex flex-wrap gap-[6px]">
        <span className={cn("inline-flex h-[20px] items-center px-[8px] text-[10px] leading-none", STAGE_CHIP["Challenge Phase"])}>Challenge Phase</span>
        <span className={cn("inline-flex h-[20px] items-center px-[8px] text-[10px] leading-none", STAGE_CHIP["Funded Stage"])}>Passed</span>
      </span>
    </li>
  );
}

/** Figma "Sub Accounts": Active/Inactive tabs, 4 totals, account rows with drawdown/target rings, Start New Challenge. */
export function SubAccounts() {
  const [tab, setTab] = useState<"Active" | "Inactive">("Active");
  const { data: accounts = [], isLoading, isError } = useAccounts();
  const active = accounts.filter(isActiveAccount);
  const funded = active.filter((a) => a.stage === "FUNDED");
  // Demo accounts are listed but their virtual balance is not counted in the money totals
  const demos = active.filter(isDemoAccount);
  const real = active.filter((a) => !isDemoAccount(a));
  const shown = accounts.filter((a) => isActiveAccount(a) === (tab === "Active"));
  const history = tab === "Inactive" ? accounts.filter((a) => a.challengeHistory) : [];
  // Three rows in view, the rest scroll (rows can wrap on small screens, so the cap is measured)
  const list = useCapToRows<HTMLUListElement>(3, shown.length + history.length);

  // Same queries as the rows (shared cache): today's PnL = equity - day-start balance, summed.
  const risks = useQueries({
    queries: real.map((a) => ({ queryKey: ["trading", "risk", a.id], queryFn: () => api<AccountRisk>(`/trading/accounts/${a.id}/risk`), refetchInterval: 60_000 })),
  });
  const dailyPnl = risks.reduce((s, r) => s + (r.data ? Number(r.data.equity) - Number(r.data.dailyLoss.dayStartBalance) : 0), 0);
  const sum = (list: TradingAccount[]) => list.reduce((s, a) => s + Number(a.startingBalance), 0);
  const maxFunding = usePublicStats().data?.maxTotalFundingUsd;
  const totals = [
    { label: "Allocation", value: whole(sum(real)), icon: "allocation" },
    { label: "Funded", value: whole(sum(funded)), icon: "funded" },
    { label: "Daily PnL", value: whole(dailyPnl), icon: "daily" },
    // Per-trader cap on active funded capital (backend rule, from GET /stats)
    { label: "Max Funding", value: maxFunding ? whole(maxFunding) : "—", icon: "max" },
  ] as const;

  return (
    <Panel className="px-[16px] pb-[16px] pt-[16.7px]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <PanelTitle>Sub Accounts</PanelTitle>
          <p className="mt-[2px] text-[12px] leading-[1.3] text-white/50">
            {active.length} Active · {funded.length} Funded · {real.length - funded.length} Evaluation{demos.length > 0 && ` · ${demos.length} Demo`}
          </p>
        </div>
        <div role="tablist" aria-label="Account status" className="flex gap-[9px]">
          {(["Active", "Inactive"] as const).map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)} className={tabChip(tab === t)}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <dl className="mt-[16px] grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-[8px]">
        {totals.map(({ label, value, icon }) => {
          return (
            <div key={label} className="flex items-center gap-[6px] border-[0.7px] border-white/[0.06] bg-white/[0.03] px-[8px] py-[10px]">
              {/* Figma tile: gold-tinted 32px box with a gold-gradient glyph */}
              <Image src={TOTAL_ICONS[icon]} alt="" width={32} height={32} unoptimized className="h-[28px] w-[28px] shrink-0" />
              <div className="min-w-0">
                <dt className="whitespace-nowrap text-[9px] uppercase leading-[1.2] tracking-[0.05em] text-white/40">{label}</dt>
                <dd className="mt-[2px] truncate text-[14px] leading-[1.2] text-white">{value}</dd>
              </div>
            </div>
          );
        })}
      </dl>

      <ul ref={list.ref} style={list.style} className={cn("mt-[12px] flex flex-col gap-[8px]", list.scrolls && cn(CAPPED_SCROLL, "pr-[10px]"))}>
        {shown.map((a) => (
          <AccountRow key={a.id} a={a} />
        ))}
        {history.map((a) => (
          <ChallengeHistoryRow key={`history-${a.id}`} a={a} />
        ))}
        {shown.length === 0 && history.length === 0 && (
          <li className="py-6 text-center text-[12px] text-white/50">
            {isLoading
              ? "Loading accounts…"
              : isError
                ? "Couldn't load your accounts. Please refresh."
                : tab === "Active" && accounts.length === 0
                  ? "No accounts yet. Start a challenge to get your first trading account."
                  : `No ${tab.toLowerCase()} accounts.`}
          </li>
        )}
      </ul>

      <Link
        href={`${TRADER_BASE}/challenges`}
        className="mt-[14px] inline-flex h-[41px] w-full items-center justify-center gap-[7.5px] bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] text-[14px] text-ink transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
      >
        <Plus aria-hidden className="h-[16px] w-[16px]" />
        Start New Challenge
      </Link>
    </Panel>
  );
}