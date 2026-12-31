"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ApiPerformance, ApiTradeHistory } from "@/components/terminal/tradingApi";
import type { LifetimeStat, PnlDay, PnlRange } from "./data";
import type { TradingAccount } from "./traderApi";

/*
 * Real numbers for the dashboard home "Cumulative PnL" and "Lifetime stats" panels.
 * Per account: GET /trading/accounts/:id/performance (net trading result per UTC day)
 *              GET /trading/accounts/:id/trades      (every closed trade: size, prices, duration, net)
 * Payouts:     GET /payouts (the trader's payouts; paid = SENT or CONFIRMED)
 */

export type MyPayout = { accountId: string; amount: string; status: string; createdAt: string; updatedAt: string };

export function useMyPayouts() {
  return useQuery({ queryKey: ["payouts", "mine"], queryFn: () => api<MyPayout[]>("/payouts"), staleTime: 60_000, retry: false });
}

/** Performance + trade history of every given account (one request pair per account, cached by react-query). */
export function useAccountsPerformance(ids: string[]) {
  const perf = useQueries({
    queries: ids.map((id) => ({ queryKey: ["trading", "performance", id], queryFn: () => api<ApiPerformance>(`/trading/accounts/${id}/performance`), staleTime: 5 * 60_000, retry: false })),
  });
  const trades = useQueries({
    queries: ids.map((id) => ({ queryKey: ["trading", "trades", id], queryFn: () => api<ApiTradeHistory>(`/trading/accounts/${id}/trades`), staleTime: 5 * 60_000, retry: false })),
  });
  return {
    perf: Object.fromEntries(ids.map((id, i) => [id, perf[i].data])) as Record<string, ApiPerformance | undefined>,
    trades: Object.fromEntries(ids.map((id, i) => [id, trades[i].data])) as Record<string, ApiTradeHistory | undefined>,
    loading: perf.some((q) => q.isPending) || trades.some((q) => q.isPending),
  };
}

const RANGE_DAYS: Record<PnlRange, number> = { All: Infinity, "30d": 30, "7d": 7 };

/** First UTC date (YYYY-MM-DD) inside the range, counting today as day 1; "" for All. */
export function rangeStart(range: PnlRange) {
  const days = RANGE_DAYS[range];
  return days === Infinity ? "" : new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Daily net trading result of the selected accounts added up per UTC day (days with trading only), inside the range. */
export function dailyPnl(ids: string[], perf: Record<string, ApiPerformance | undefined>, range: PnlRange): PnlDay[] {
  const from = rangeStart(range);
  const byDay = new Map<string, { pnl: number; trades: number }>();
  for (const id of ids)
    for (const d of perf[id]?.daily ?? []) {
      if (d.date < from) continue;
      const row = byDay.get(d.date) ?? { pnl: 0, trades: 0 };
      row.pnl += n(d.net);
      row.trades += d.fills;
      byDay.set(d.date, row);
    }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => {
      const dt = new Date(`${date}T00:00:00Z`);
      return {
        date: dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        label: dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }),
        pnl: Math.round(v.pnl * 100) / 100,
        trades: v.trades,
      };
    });
}

const usd = (v: number, signed = false) => `${v < 0 ? "-" : signed && v > 0 ? "+" : ""}$${Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 })}`;
const compact = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${Math.round(v)}`);
const hold = (sec: number) => {
  const m = Math.round(sec / 60);
  return sec < 60 ? `${Math.round(sec)}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};
const tone = (v: number) => (v > 0 ? "green" : v < 0 ? "red" : undefined);

/**
 * Lifetime stats of the selected accounts inside the range:
 *   Realized PnL     = sum of the daily net trading results (realized P&L minus fees)
 *   Total ROI        = Realized PnL / sum of the accounts' starting balances
 *   Total Payouts    = paid payouts (SENT / CONFIRMED) of these accounts
 *   Volume           = closed trades, entry + exit notional
 *   Trading Days     = UTC days with at least one fill
 *   Win Rate         = winning closes / (winning + losing closes), gross result; break-even closes are left out
 *   Avg Profit / Day = Realized PnL / Trading Days
 *   Avg Hold Time    = average open -> close time of the closed trades
 */
export function lifetimeStats(
  accounts: TradingAccount[],
  perf: Record<string, ApiPerformance | undefined>,
  trades: Record<string, ApiTradeHistory | undefined>,
  payouts: MyPayout[],
  range: PnlRange,
): LifetimeStat[] {
  const ids = accounts.map((a) => a.id);
  const from = rangeStart(range);
  const days = dailyPnl(ids, perf, range);
  const realized = days.reduce((s, d) => s + d.pnl, 0);
  const capital = accounts.reduce((s, a) => s + n(a.startingBalance), 0);
  const closes = ids.flatMap((id) => trades[id]?.trades ?? []).filter((t) => t.closedAt.slice(0, 10) >= from);
  const wins = closes.filter((t) => n(t.gross) > 0).length;
  const losses = closes.filter((t) => n(t.gross) < 0).length;
  const volume = closes.reduce((s, t) => s + n(t.size) * (n(t.entryPrice) + n(t.exitPrice)), 0);
  const held = closes.filter((t) => t.durationSec != null);
  const paid = payouts
    .filter((p) => ids.includes(p.accountId) && (p.status === "SENT" || p.status === "CONFIRMED") && p.createdAt.slice(0, 10) >= from)
    .reduce((s, p) => s + n(p.amount), 0);
  const roi = capital > 0 ? (realized / capital) * 100 : 0;
  return [
    { label: "Realized PnL", value: usd(realized, true), tone: tone(realized) },
    { label: "Total ROI", value: `${roi > 0 ? "+" : ""}${roi.toFixed(2)}%`, tone: tone(roi) },
    { label: "Total Payouts", value: usd(paid) },
    { label: "Volume", value: compact(volume) },
    { label: "Trading Days", value: String(days.length) },
    { label: "Win Rate", value: wins + losses ? `${Math.round((wins / (wins + losses)) * 100)}%` : "—", highlight: true },
    { label: "Avg Profit / Day", value: days.length ? usd(realized / days.length, true) : "—", tone: days.length ? tone(realized) : undefined },
    { label: "Avg Hold Time", value: held.length ? hold(held.reduce((s, t) => s + (t.durationSec ?? 0), 0) / held.length) : "—" },
  ];
}
