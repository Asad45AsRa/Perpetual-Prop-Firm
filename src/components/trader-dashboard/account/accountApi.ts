"use client";

import { useMemo } from "react";
import {
  useAccountStream,
  usePerformance,
  useRisk,
  accountNo,
  useTradeHistory,
  useTradingAccounts,
  type ApiAccount,
  type ApiFill,
  type ApiOverview,
  type ApiPerformance,
  type ApiPosition,
  type ApiRisk,
  type ApiTrade,
  type ApiTradeHistory,
} from "@/components/terminal/tradingApi";
import type { SubAccount } from "../data";
import { useTabState } from "@/components/terminal/TradingPrefs";
import type { ClosedTrade, Position } from "./data";

/*
 * Live data for the Account Dashboard (Equity & Live Positions / Stats & Discipline / Trade Log).
 * Everything comes from the backend risk and trading engine, nothing is calculated again here:
 *   GET /trading/accounts                       account list
 *   WS  /ws/account                             balance, equity, positions (live marks, epoch open time)
 *   GET /trading/accounts/:id/risk              daily loss, max drawdown, profit target (official + projected), breach
 *   GET /trading/accounts/:id/performance       win rate, profit factor, streaks, daily net trading result
 *   GET /trading/accounts/:id/trades            every closed trade (open time, duration, fees, funding), ledger balance per day, totals
 * When nobody is signed in (or there is no account yet) the dashboard keeps its demo numbers, like the terminal.
 */

export type LiveAccountData = {
  meta: ApiAccount;
  overview: ApiOverview | null;
  risk: ApiRisk | null;
  perf: ApiPerformance | null;
  history: ApiTradeHistory | null;
  fills: ApiFill[];
};

const n = (v: unknown, fallback = 0) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : fallback;
};

const compact = (v: number) => (v >= 1e6 ? `$${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${+(v / 1e3).toFixed(1)}K` : `$${v}`);

/** Backend account -> the shape the account header and switcher already render. */
export function toSubAccount(m: ApiAccount, overview: ApiOverview | null): SubAccount {
  const status = overview?.status ?? m.status;
  const breached = status === "BREACHED" || status === "DISABLED";
  const start = n(m.startingBalance);
  const demo = m.plan?.productKey === "DEMO";
  return {
    id: m.id,
    name: `${demo ? "Demo" : "Account"} #${accountNo(m)}`,
    size: compact(start),
    details: `$${start.toLocaleString("en-US")} · ${m.plan?.name ?? m.stage}`,
    status: breached ? "Breached" : status === "PASSED" ? "Passed" : "Active",
    stage: breached ? "Breached" : demo ? "Demo" : m.stage === "FUNDED" ? "Funded Stage" : "Challenge Phase",
    active: status === "ACTIVE" || status === "PASSED",
    gauges: [],
    demo,
    challengePassed: !!m.challengeHistory,
    instant: m.plan?.productKey ? m.plan.productKey === "INSTANT" : m.plan?.name === "Instant",
  };
}

/**
 * Accounts of the signed-in trader plus the live data of the selected one.
 * mode "demo": not signed in / no account / backend unreachable (the dashboard keeps its sample numbers).
 */
export function useAccountDashboard() {
  const { metas, status } = useTradingAccounts();
  // Same saved pick as the terminal and payouts, so the selected account follows the trader across screens
  const [picked, setPicked] = useTabState<string>("account", "");
  const mode: "loading" | "demo" | "live" = status === "loading" ? "loading" : status === "ready" && metas.length > 0 ? "live" : "demo";
  const selectedId = mode === "live" ? (metas.find((a) => a.id === picked)?.id ?? metas[0].id) : null;

  const stream = useAccountStream(selectedId);
  const risk = useRisk(selectedId);
  const perf = usePerformance(selectedId);
  const history = useTradeHistory(selectedId);

  const accounts = useMemo(
    () => (mode === "live" ? metas.map((m) => toSubAccount(m, m.id === selectedId ? stream.overview : null)) : []),
    [mode, metas, selectedId, stream.overview],
  );

  const meta = metas.find((m) => m.id === selectedId) ?? null;
  // Data of another account never shows: every query is keyed by the selected id, and a row of an old id is dropped
  const data: LiveAccountData | null = meta
    ? {
        meta,
        overview: stream.overview && stream.overview.id === meta.id ? stream.overview : null,
        risk: risk.data ?? null,
        perf: perf.data?.accountId === meta.id ? perf.data : null,
        history: history.data ?? null,
        fills: stream.fills,
      }
    : null;

  return { mode, status, accounts, selectedId, select: setPicked, data };
}

/* ---------------- Derived views ---------------- */

/** "2026-12-05T14:00:12.000Z" -> "2026-12-05 14:00 UTC" style cell text (UTC, no seconds). */
export const utcText = (iso: string) => iso.slice(0, 16).replace("T", " ");

/** 900 -> "15m", 3900 -> "1h 05m", 187200 -> "2d 4h". */
export function durationText(sec: number) {
  const m = Math.floor(sec / 60);
  if (sec < 60) return `${Math.max(0, Math.round(sec))}s`;
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${String(m % 60).padStart(2, "0")}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/** Closed trades exactly as the backend rebuilt them. A missing open time stays "—" (never invented). */
export function closedTrades(trades: ApiTrade[]): ClosedTrade[] {
  return trades.map((t) => ({
    id: t.id,
    market: t.symbol,
    side: t.side === "LONG" ? "Long" : "Short",
    opened: t.openedAt ? utcText(t.openedAt) : "—",
    closed: utcText(t.closedAt),
    duration: t.durationSec != null ? durationText(t.durationSec) : "—",
    gross: n(t.gross),
    fees: n(t.fees),
    funding: n(t.funding),
    net: n(t.net),
    // Card = the closing fill: a long is closed by a SELL at the exit price. fee = gross - net keeps the card's net equal to the log's (fees and funding).
    card: { side: t.side === "LONG" ? "SELL" : "BUY", price: n(t.exitPrice), size: n(t.size), realizedPnl: n(t.gross), fee: n(t.gross) - n(t.net), createdAt: t.closedAt },
  }));
}

export function livePositions(positions: ApiPosition[]): Position[] {
  return positions.map((p) => {
    const pnl = n(p.unrealizedPnl);
    const margin = n(p.margin);
    return {
      id: p.id,
      market: p.symbol,
      leverage: p.leverage,
      side: p.side === "LONG" ? "Long" : "Short",
      size: n(p.size),
      entry: n(p.entryPrice),
      mark: n(p.markPrice),
      pnl,
      roe: margin > 0 ? Math.round((pnl / margin) * 10_000) / 100 : 0,
      opened: p.openedAt ? `${utcText(p.openedAt)} UTC` : "—",
    };
  });
}

/** A win / loss is decided on the gross result (same rule as the performance report); exactly 0 is break-even. */
const outcome = (t: ApiTrade) => (n(t.gross) > 0 ? "win" : n(t.gross) < 0 ? "loss" : "even");

/** Per market, over every closed trade: net after entry + exit fees and funding (sums to the account's closed-trade net). */
export function marketStats(trades: ApiTrade[]) {
  const map = new Map<string, { trades: number; wins: number; net: number; fees: number; volume: number }>();
  for (const t of trades) {
    const row = map.get(t.symbol) ?? { trades: 0, wins: 0, net: 0, fees: 0, volume: 0 };
    row.trades += 1;
    if (outcome(t) === "win") row.wins += 1;
    row.net += n(t.net);
    row.fees += n(t.fees);
    row.volume += n(t.size) * (n(t.entryPrice) + n(t.exitPrice));
    map.set(t.symbol, row);
  }
  return [...map.entries()].map(([market, v]) => ({ market, ...v })).sort((a, b) => b.volume - a.volume);
}

/** Long / short split of the closed trades, same basis as marketStats. */
export function sideStats(trades: ApiTrade[]) {
  const out = { Long: { closed: 0, wins: 0, net: 0 }, Short: { closed: 0, wins: 0, net: 0 } };
  for (const t of trades) {
    const s = out[t.side === "LONG" ? "Long" : "Short"];
    s.closed += 1;
    if (outcome(t) === "win") s.wins += 1;
    s.net += n(t.net);
  }
  return out;
}

export const breakEvenCount = (trades: ApiTrade[]) => trades.filter((t) => outcome(t) === "even").length;

/** Ledger balance at the end of each UTC day (fees, funding and adjustments included); the last point is the booked balance. */
export function realizedBalanceSeries(history: ApiTradeHistory | null, startingBalance: number) {
  const pts = (history?.balanceSeries ?? []).map((p) => ({
    day: p.date,
    date: new Date(`${p.date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    balance: n(p.balance),
  }));
  return pts.length > 0 ? pts : [{ day: new Date().toISOString().slice(0, 10), date: "Start", balance: startingBalance }];
}

export const dailyPnlMap = (perf: ApiPerformance | null): Record<string, number> => Object.fromEntries((perf?.daily ?? []).map((d) => [d.date, n(d.net)]));

export const money = (v: number, signed = false) => `${v < 0 ? "-" : signed && v > 0 ? "+" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = n;