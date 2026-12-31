"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { Notifications } from "@/components/affiliate-dashboard/Notifications";

import { LifetimePayoutsPill, SignedInUserMenu } from "@/components/trader-dashboard/TraderShell";
import { StageChip } from "@/components/trader-dashboard/SubAccounts";
import type { AccountStage } from "@/components/trader-dashboard/data";
import { useCapToRows } from "@/lib/useCapToRows";
import { TRADE_COLORS, fmtUsd, terminalAccounts, type TerminalAccount } from "./data";
import { Divider, Ring, Stat } from "./ui";
import { useMask } from "./TradingPrefs";
import { isLive } from "./tradingApi";

/** Figma account switcher: Active / Inactive tabs, then one row per account (name + size · plan · split). */
function AccountSwitcher({ account, accounts, onSelect }: { account: TerminalAccount; accounts: TerminalAccount[]; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"active" | "inactive">(account.active ? "active" : "inactive");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const active = accounts.filter((a) => a.active);
  const inactive = accounts.filter((a) => !a.active);
  const list = tab === "active" ? active : inactive;
  const history = accounts.filter((a) => a.challengePassed);
  // Four rows visible, the rest scroll (themed scrollbar); measured, so it follows the row height
  const cap = useCapToRows<HTMLUListElement>(4, open ? list.length + (tab === "inactive" ? history.length : 0) : 0);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-[41px] items-center gap-[6px] border-[0.57px] border-white/[0.06] bg-[rgba(15,15,15,0.3)] px-[10px] text-[14px] text-white md:px-[16px]"
      >
        <span className="whitespace-nowrap">{account.name}</span>
        <ChevronDown aria-hidden className={cn("h-[16px] w-[16px] transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-30 w-[182px] border-[0.57px] border-white/[0.06] [background:linear-gradient(rgb(var(--accent)/0.06),rgb(var(--accent)/0.06)),#0F0F0F] shadow-[0_12px_32px_rgba(0,0,0,0.5)]">
          <div className="flex gap-[6px] p-[9px]">
            {(["active", "inactive"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={cn(
                  "h-[30px] flex-1 text-[10px] capitalize",
                  tab === t ? "border-[0.57px] border-gold-accent bg-gold-accent/10 text-white/70" : "bg-white/[0.04] text-white/50",
                )}
              >
                {t} {t === "active" ? active.length : inactive.length + history.length}
              </button>
            ))}
          </div>
          {/* Four accounts visible; the rest scroll (themed scrollbar on the terminal) */}
          <ul ref={cap.ref} style={cap.style} role="listbox" aria-label="Trading account" className={cn(cap.scrolls && "overflow-y-auto overscroll-contain")}>
            {list.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={a.id === account.id}
                  onClick={() => {
                    onSelect(a.id);
                    setOpen(false);
                  }}
                  className={cn("w-full border-t border-white/[0.06] px-[10px] py-[9px] text-left hover:bg-white/[0.03]", a.id === account.id && "bg-gold-accent/10")}
                >
                  <span className="block text-[14px] text-white">{a.name}</span>
                  <span className="mt-[4px] block text-[12px] text-white/50">{a.details}</span>
                  {(() => {
                    // Stage chip for every account, as on the Home list (chip colour, label)
                    const [stage, label]: [AccountStage, string] | [null, null] = a.breached
                      ? ["Breached", "Breached"]
                      : !isLive(a)
                        ? [null, null]
                        : a.demo
                          ? ["Demo", "Demo"]
                          : a.status === "PASSED"
                            ? ["Funded Stage", "Challenge Passed"]
                            : a.stage === "FUNDED"
                              ? ["Funded Stage", "Funded Stage"]
                              : ["Challenge Phase", "Challenge Phase"];
                    return stage && <StageChip stage={stage} label={label} className="mt-[6px]" />;
                  })()}
                </button>
              </li>
            ))}
            {tab === "inactive" &&
              history.map((a) => (
                // The passed challenge phase of a funded account (same account): opens that account
                <li key={`history-${a.id}`}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => {
                      onSelect(a.id);
                      setOpen(false);
                    }}
                    className="w-full border-t border-white/[0.06] px-[10px] py-[9px] text-left hover:bg-white/[0.03]"
                  >
                    <span className="block text-[14px] text-white">{a.name}</span>
                    <span className="mt-[4px] block text-[12px] text-white/50">{a.details}</span>
                    <StageChip stage="Funded Stage" label="Challenge Passed" className="mt-[6px]" />
                  </button>
                </li>
              ))}
            {list.length === 0 && (tab === "active" || history.length === 0) && <li className="border-t border-white/[0.06] px-[10px] py-[12px] text-[12px] text-white/40">No {tab} accounts</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Figma top bar: account switcher, status, account stats, the three limit rings, payouts, bell and profile. */
// used = share of the rule used (0-100), rate = the rule as % of the account -> "0.68%" of the account
const ofAccount = (used: number, rate?: number) => (rate ? `${+((used * rate) / 100).toFixed(2)}%` : undefined);
const ruleLabel = (label: string, rate?: number) => (rate ? `${label} · ${+rate.toFixed(2)}%` : label);

export function AccountBar({ account, accounts = terminalAccounts, onSelect, onMenu }: { account: TerminalAccount; accounts?: TerminalAccount[]; onSelect: (id: string) => void; onMenu: () => void }) {
  const mask = useMask();
  // Rule sizes as % of the account (live accounts only; demo rings keep plain %)
  const rates = isLive(account) ? { daily: account.dailyLossRatePct, dd: account.maxDdRatePct, target: account.profitRatePct } : null;
  return (
    <header className="relative flex flex-wrap items-center gap-[8px] border border-gold-accent/[0.13] bg-[#0a0805] bg-cover bg-center max-md:bg-[length:100%_100%] [background-image:var(--bar-mobile)] md:[background-image:var(--bar-desktop)] px-[10px] py-[16px] md:h-[74px] md:flex-nowrap md:gap-[11px] md:px-[14px] md:py-0">
      {/* Figma bar artwork per theme: --bar-mobile / --bar-desktop are set on the terminal root (themeVars). Phones stretch the 469x74 art to the taller two-row header so its edge glow is not cropped. */}
      <button
        type="button"
        onClick={onMenu}
        aria-label="Open menu"
        className="relative flex h-[34px] w-[34px] shrink-0 items-center justify-center border-[0.57px] border-white/[0.13] text-white/70 lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Phones: the Breached chip sits under the account picker so the top row keeps its layout */}
      <div className="relative flex shrink-0 flex-col items-start gap-[4px] md:flex-row md:items-center md:gap-[11px]">
        <AccountSwitcher account={account} accounts={accounts} onSelect={onSelect} />
        {account.breached && (
          <span className="flex h-[20px] items-center border-l border-trade-short bg-[rgba(255,70,70,0.07)] px-[8px] text-[11px] text-trade-short md:h-[34px] md:px-[10px] md:text-[12px]">Breached</span>
        )}
      </div>

      {/* Stats and rings: own scrolling row on phones, inline from md. */}
      <div className="relative order-last flex w-full min-w-0 items-center gap-[12px] overflow-x-auto [scrollbar-width:none] md:order-none md:w-auto md:flex-1 md:px-[10px]">
        <Stat label="Balance" value={mask(fmtUsd(account.balance))} />
        <Divider className="h-[43px]" />
        <Stat label="Equity" value={mask(fmtUsd(account.equity))} />
        <Divider className="h-[43px]" />
        <Stat label="Available margin" value={mask(fmtUsd(account.availableMargin))} />
        <Divider className="h-[43px]" />
        <Stat label="Net realized P&L" value={mask(fmtUsd(account.netRealizedPnl).replace("−$", "$-"))} />
        <Divider className="h-[43px]" />
        {/* The full circle is the rule (e.g. 10% target): 1% made of a 10% target fills 10%. Centre = % of the account, label = the rule. */}
        <Ring value={account.dailyLoss} color={TRADE_COLORS.blue} label={ruleLabel("Daily Loss", rates?.daily)} text={ofAccount(account.dailyLoss, rates?.daily)} />
        <Divider className="h-[43px]" />
        <Ring value={account.maxDd} color={TRADE_COLORS.short} label={ruleLabel("Max DD", rates?.dd)} text={ofAccount(account.maxDd, rates?.dd)} />
        {account.profitTargetEnabled !== false && (
          <>
            <Divider className="h-[43px]" />
            <Ring value={account.profitTarget} color={TRADE_COLORS.long} label={ruleLabel("Profit Target", rates?.target)} text={ofAccount(account.profitTarget, rates?.target)} />
          </>
        )}
      </div>

      <div className="relative ml-auto flex shrink-0 items-center gap-[9px]">
        <LifetimePayoutsPill />
        <Notifications />
        <SignedInUserMenu />
      </div>
    </header>
  );
}