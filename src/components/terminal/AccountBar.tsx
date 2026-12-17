"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { Notifications } from "@/components/affiliate-dashboard/Notifications";

import { LifetimePayoutsPill, SignedInUserMenu } from "@/components/trader-dashboard/TraderShell";
import { TRADE_COLORS, fmtUsd, terminalAccounts, type TerminalAccount } from "./data";
import { Divider, Ring, Stat } from "./ui";
import { useMask } from "./TradingPrefs";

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
        <div className="absolute left-0 top-[calc(100%+4px)] z-30 w-[182px] border-[0.57px] border-white/[0.06] bg-[#141210] shadow-[0_12px_32px_rgba(0,0,0,0.5)]">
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
                {t} {t === "active" ? active.length : inactive.length}
              </button>
            ))}
          </div>
          <ul role="listbox" aria-label="Trading account">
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
                </button>
              </li>
            ))}
            {list.length === 0 && <li className="border-t border-white/[0.06] px-[10px] py-[12px] text-[12px] text-white/40">No {tab} accounts</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Figma top bar: account switcher, status, account stats, the three limit rings, payouts, bell and profile. */
export function AccountBar({ account, accounts = terminalAccounts, onSelect, onMenu }: { account: TerminalAccount; accounts?: TerminalAccount[]; onSelect: (id: string) => void; onMenu: () => void }) {
  const mask = useMask();
  return (
    <header className="relative flex flex-wrap items-center gap-[8px] border border-gold-accent/[0.13] bg-[#0a0805] px-[10px] py-[16px] md:h-[74px] md:flex-nowrap md:gap-[11px] md:px-[14px] md:py-0">
      {/* Figma glow rebuilt in CSS: warm light from the top centre, fading to the dark bar. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_140%_at_50%_0%,rgba(255,247,228,0.16)_0%,rgba(153,128,74,0.08)_45%,rgba(0,0,0,0)_100%)]" />

      <button
        type="button"
        onClick={onMenu}
        aria-label="Open menu"
        className="relative flex h-[34px] w-[34px] shrink-0 items-center justify-center border-[0.57px] border-white/[0.13] text-white/70 lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="relative flex shrink-0 items-center gap-[8px] md:gap-[11px]">
        <AccountSwitcher account={account} accounts={accounts} onSelect={onSelect} />
        {account.breached && (
          <span className="flex h-[34px] items-center border-l border-trade-short bg-[rgba(255,70,70,0.07)] px-[10px] text-[12px] text-trade-short">Breached</span>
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
        <Ring value={account.dailyLoss} color={TRADE_COLORS.blue} label="Daily Loss" />
        <Divider className="h-[43px]" />
        <Ring value={account.maxDd} color={TRADE_COLORS.short} label="Max DD" />
        {account.profitTargetEnabled !== false && (
          <>
            <Divider className="h-[43px]" />
            <Ring value={account.profitTarget} color={TRADE_COLORS.long} label="Profit Target" />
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