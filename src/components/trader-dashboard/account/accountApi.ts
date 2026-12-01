"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import {
  useAccountStream,
  usePerformance,
  useRisk,
  useTradingAccounts,
  type ApiAccount,
  type ApiFill,
  type ApiOverview,
  type ApiPerformance,
  type ApiPosition,
  type ApiRisk,
} from "@/components/terminal/tradingApi";
import type { SubAccount } from "../data";
import type { ClosedTrade, Position } from "./data";

/*
 * Live data for the Account Dashboard (Equity & Live Positions / Stats & Discipline / Trade Log).
 * Everything comes from the backend risk and trading engine, nothing is calculated again here:
 *   GET /trading/accounts                       account list
 *   WS  /ws/account                             balance, equity, positions (live marks)
 *   GET /trading/accounts/:id/risk              daily loss, max drawdown, profit target, breach
 *   GET /trading/accounts/:id/performance       win rate, profit factor, streaks, daily net result
 *   GET /trading/accounts/:id/fills             latest 50 fills (trade log, market mix, long / short split)
 *   GET /trading/accounts/:id/funding           funding paid / received
 * When nobody is signed in (or there is no account yet) the dashboard keeps its demo numbers, like the terminal.
 */

export type LiveAccountData = {
  meta: ApiAccount;
  overview: ApiOverview | null;
  risk: ApiRisk | null;
  perf: ApiPerformance | null;
  fills: ApiFill[];
  funding: number;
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
  return {
    id: m.id,
    name: `Account #PE-${m.id.slice(-4).toUpperCase()}`,
    size: compact(start),
    details: `${compact(start)} · ${m.plan?.name ?? m.stage}`,
    status: breached ? "Breached" : status === "PASSED" ? "Passed" : "Active",
    stage: breached ? "Breached" : m.stage === "FUNDED" ? "Funded Stage" : "Challenge Phase",
    active: status === "ACTIVE" || status === "PASSED",
    gauges: [],
  };
}

/** Funding paid / received on the account (negative = paid). */
function useFundingTotal(accountId: string | null) {
  const q = useQuery({
    queryKey: ["trading", "funding-total", accountId],
    queryFn: async () => (await api<{ payments: { amount: string | null }[] }>(`/trading/accounts/${accountId}/funding`)).payments.reduce((s, p) => s + n(p.amount), 0),
    enabled: !!accountId,
    refetchInterval: 60_000,
    retry: false,
  });
  return q.data ?? 0;
}

/**
 * Accounts of the signed-in trader plus the live data of the selected one.
 * mode "demo": not signed in / no account / backend unreachable (the dashboard keeps its sample numbers).
 */
export function useAccountDashboard() {
  const { metas, status } = useTradingAccounts();
  const [picked, setPicked] = useState<string | null>(null);
  const mode: "loading" | "demo" | "live" = status === "loading" ? "loading" : status === "ready" && metas.length > 0 ? "live" : "demo";
  const selectedId = mode === "live" ? (metas.find((a) => a.id === picked)?.id ?? metas[0].id) : null;

  const stream = useAccountStream(selectedId);
  const risk = useRisk(selectedId);
  const perf = usePerformance(selectedId);
  const funding = useFundingTotal(selectedId);

  const accounts = useMemo(
    () => (mode === "live" ? metas.map((m) => toSubAccount(m, m.id === selectedId ? stream.overview : null)) : []),
    [mode, metas, selectedId, stream.overview],
  );

  const meta = metas.find((m) => m.id === selectedId) ?? null;
  const data: LiveAccountData | null = meta
    ? { meta, overview: stream.overview, risk: risk.data ?? null, perf: perf.data ?? null, fills: stream.fills, funding }
    : null;

  return { mode, accounts, selectedId, select: setPicked, data };
}

/* ---------------- Derived views ---------------- */

export const isClose = (f: ApiFill) => n(f.realizedPnl) !== 0;

/** A closing SELL ends a long, a closing BUY ends a short (one net position per market). */
const closedSide = (f: ApiFill): "Long" | "Short" => (f.side === "SELL" ? "Long" : "Short");

const utc = (iso: string) => iso.slice(0, 16).replace("T", " ");

/** Closed trades = fills that realized a profit or a loss. The backend does not store the open time of a position. */
export function closedTrades(fills: ApiFill[]): ClosedTrade[] {
  return fills.filter(isClose).map((f) => {
    const gross = n(f.realizedPnl);
    const fee = n(f.fee);
    return { id: f.id, market: f.symbol, side: closedSide(f), opened: "—", closed: utc(f.createdAt), duration: "—", gross, fees: fee, funding: 0, net: gross - fee };
  });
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
      opened: "—",
    };
  });
}

/** Net result (realized minus fee) of the closing fills per market. */
export function marketStats(fills: ApiFill[]) {
  const map = new Map<string, { trades: number; wins: number; net: number; fees: number; volume: number }>();
  for (const f of fills) {
    const row = map.get(f.symbol) ?? { trades: 0, wins: 0, net: 0, fees: 0, volume: 0 };
    row.fees += n(f.fee);
    row.volume += n(f.price) * n(f.size);
    if (isClose(f)) {
      row.trades += 1;
      if (n(f.realizedPnl) > 0) row.wins += 1;
      row.net += n(f.realizedPnl) - n(f.fee);
    }
    map.set(f.symbol, row);
  }
  return [...map.entries()].map(([market, v]) => ({ market, ...v })).sort((a, b) => b.volume - a.volume);
}

/** Long / short split of the closed trades. */
export function sideStats(fills: ApiFill[]) {
  const out = { Long: { closed: 0, wins: 0, net: 0 }, Short: { closed: 0, wins: 0, net: 0 } };
  for (const f of fills.filter(isClose)) {
    const s = out[closedSide(f)];
    s.closed += 1;
    if (n(f.realizedPnl) > 0) s.wins += 1;
    s.net += n(f.realizedPnl) - n(f.fee);
  }
  return out;
}

/** Realized balance per UTC day: starting balance plus the cumulative net result at the end of the day. */
export function realizedBalanceSeries(perf: ApiPerformance | null, startingBalance: number) {
  const days = (perf?.daily ?? []).map((d) => ({
    date: new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    balance: Math.round((startingBalance + n(d.cumulative)) * 100) / 100,
  }));
  return days.length > 0 ? days : [{ date: "Start", balance: startingBalance }];
}

export const dailyPnlMap = (perf: ApiPerformance | null): Record<string, number> => Object.fromEntries((perf?.daily ?? []).map((d) => [d.date, n(d.net)]));

export const money = (v: number, signed = false) => `${v < 0 ? "-" : signed && v > 0 ? "+" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = n;
