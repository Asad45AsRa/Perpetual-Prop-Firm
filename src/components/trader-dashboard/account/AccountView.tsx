"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { subAccounts } from "../data";
import { AccountHeader } from "./AccountHeader";
import { AccountNotices } from "./AccountNotices";
import { closedTrades, useAccountDashboard } from "./accountApi";
import { useMyPayouts } from "../performanceData";
import { ACCOUNT_TABS, type AccountTab } from "./data";
import { EquityTab } from "./EquityTab";
import { StatsTab } from "./StatsTab";
import { TradeLogTab } from "./TradeLogTab";

/**
 * Account Dashboard body: account header + switcher, the 3 Figma tabs, and the active tab's content.
 * Signed in with an account: real numbers from the risk / trading engine. Otherwise the demo numbers stay.
 */
export function AccountView() {
  const [demoId, setDemoId] = useState("PE-1");
  const [tab, setTab] = useState<AccountTab>("Equity & Live Positions");
  const dash = useAccountDashboard();
  const payouts = useMyPayouts().data ?? [];
  const live = dash.mode === "live" ? dash.data : null;
  const account = live ? (dash.accounts.find((a) => a.id === dash.selectedId) ?? dash.accounts[0]) : (subAccounts.find((a) => a.id === demoId) ?? subAccounts[0]);
  const queryClient = useQueryClient();

  // The dashboard is for a signed-in trader: never show the demo account here. Loading / error / no account get their own state.
  if (!live) {
    const state = dash.mode === "loading" || (dash.mode === "live" && !dash.data) ? "loading" : dash.status === "error" ? "error" : "empty";
    return (
      <section aria-live="polite" className="mt-[37px] flex min-h-[320px] flex-col items-center justify-center gap-[14px] border-[0.7px] border-white/[0.13] bg-white/[0.03] px-[24px] py-[48px] text-center">
        {state === "loading" ? (
          <p className="text-[14px] text-white/60">Loading your accounts…</p>
        ) : state === "error" ? (
          <>
            <p className="text-[16px] text-white">Your accounts could not be loaded.</p>
            <p className="max-w-[420px] text-[13px] text-white/50">The trading server did not answer. Check your connection and try again.</p>
            <button
              type="button"
              onClick={() => void queryClient.invalidateQueries({ queryKey: ["trading", "accounts"] })}
              className="h-[38px] border-[0.57px] border-white/[0.13] bg-white/[0.06] px-[18px] text-[13px] text-white hover:bg-white/10"
            >
              Retry
            </button>
          </>
        ) : (
          <>
            <p className="text-[20px] text-white">No accounts yet</p>
            <p className="max-w-[440px] text-[13px] leading-[1.5] text-white/50">
              Start a challenge or an Instant account. Its equity, risk limits, positions, statistics and trade log will show here.
            </p>
            <Link
              href="/dashboard/challenges"
              className="flex h-[41px] items-center bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] px-[22px] text-[14px] text-ink transition-opacity hover:opacity-90"
            >
              Start a challenge
            </Link>
          </>
        )}
      </section>
    );
  }

  return (
    <div className="mt-[37px] flex flex-col gap-[16px]">
      <AccountHeader
        account={account}
        accounts={live ? dash.accounts : undefined}
        onChange={live ? dash.select : setDemoId}
        targetPct={live ? Number(live.risk?.profitTarget.progressPct ?? 0) : undefined}
        paidOut={live ? payouts.some((p) => p.accountId === live.meta.id && ["APPROVED", "SENT", "CONFIRMED"].includes(p.status)) : false}
      />
      {live && <AccountNotices risk={live.risk} />}

      <div role="tablist" aria-label="Account views" className="grid gap-[14px] border-[0.7px] border-white/[0.13] bg-white/[0.03] p-[17px] sm:grid-cols-3">
        {ACCOUNT_TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`acct-tab-${t}`}
            aria-selected={tab === t}
            aria-controls="acct-panel"
            onClick={() => setTab(t)}
            className={cn(
              "h-[41px] text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-accent",
              tab === t ? "bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] text-ink" : "bg-white/[0.06] text-white hover:bg-white/10",
            )}
          >
            {t}
          </button>
        ))}
      </div>

      <div id="acct-panel" role="tabpanel" aria-labelledby={`acct-tab-${tab}`}>
        {tab === "Equity & Live Positions" && <EquityTab accountName={account.name} live={live} />}
        {tab === "Stats & Discipline" && <StatsTab live={live} />}
        {tab === "Trade Log" && <TradeLogTab trades={live ? closedTrades(live.history?.trades ?? []) : undefined} loading={!!live && !live.history} accountLabel={account.name} />}
      </div>
    </div>
  );
}
