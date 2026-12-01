"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { env } from "@/lib/env";
import type { TerminalAccount } from "./data";

/*
 * Trading data for the terminal, all from OUR backend (/api/v1/trading/...).
 *   accounts     GET  /trading/accounts
 *   live account WS   /ws/account  (balance, equity, positions, working orders, fills; 1 s push)
 *                REST fallback: GET /trading/accounts/:id, /orders?active=true, /fills (polled when the socket is down)
 *   risk         GET  /trading/accounts/:id/risk          (daily loss, max drawdown, profit target)
 *   orders       POST /trading/accounts/:id/orders        (Idempotency-Key on every call)
 *   cancel all   DELETE /trading/accounts/:id/orders
 *   close        POST /trading/accounts/:id/positions/:symbol/close
 *   funding      GET  /trading/accounts/:id/funding       (small backend addition, see the backend files)
 * Decimals travel as strings; they are parsed to numbers only for display.
 */

/* ---------------- Backend payload types ---------------- */

type AccountStatus = "ACTIVE" | "PASSED" | "BREACHED" | "DISABLED";
export type ApiAccount = { id: string; stage: "CHALLENGE" | "FUNDED"; status: AccountStatus; startingBalance: string; plan?: { name: string } | null; createdAt: string };

export type ApiPosition = {
  id: string;
  symbol: string;
  side: "LONG" | "SHORT";
  size: string;
  entryPrice: string;
  markPrice: string;
  notional: string;
  leverage: number;
  margin: string;
  unrealizedPnl: string;
};

export type ApiOverview = {
  id: string;
  stage: string;
  status: AccountStatus;
  startingBalance: string;
  balance: string;
  unrealizedPnl: string;
  equity: string;
  availableMargin: string;
  grossExposure: string;
  positions: ApiPosition[];
};

export type ApiOrder = {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  type: "MARKET" | "LIMIT" | "STOP_MARKET" | "TAKE_PROFIT" | "STOP_LOSS";
  status: "NEW" | "PARTIALLY_FILLED" | "FILLED" | "CANCELED" | "REJECTED";
  size: string;
  filledSize: string;
  limitPrice: string | null;
  avgFillPrice?: string | null;
  triggerPrice: string | null;
  reduceOnly: boolean;
  closePosition: boolean;
  rejectReason?: string | null;
  createdAt: string;
};

export type ApiFill = {
  id: string;
  orderId: string;
  symbol: string;
  side: "BUY" | "SELL";
  price: string;
  size: string;
  fee: string;
  liquidity: "MAKER" | "TAKER";
  realizedPnl: string;
  createdAt: string;
};

export type ApiFunding = { id: string; symbol: string; side: "LONG" | "SHORT"; size: string; rate: string | null; amount: string | null; time: string };

export type ApiRisk = {
  status: AccountStatus;
  usage: { dailyUsedPct: string; staticUsedPct: string };
  dailyLoss: { allowance: string; lossToday: string };
  staticDrawdown: { limit: string; loss: string };
  profitTarget: { progressPct: string; profit: string; targetProfit: string };
  performance: { netRealizedPnl: string };
};

/** The REST list returns `market: { symbol }`, the socket returns `symbol`; both end up as `symbol`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const withSymbol = <T extends { symbol?: string }>(row: any): T => ({ ...row, symbol: row.symbol ?? row.market?.symbol ?? "" });

/* ---------------- Terminal account (what AccountBar / OrderForm already render) ---------------- */

export type LiveAccount = TerminalAccount & {
  live: true;
  stage: string;
  status: AccountStatus;
  unrealizedPnl: number;
  grossExposure: number;
  positions: ApiPosition[];
};

export const isLive = (a: TerminalAccount | LiveAccount): a is LiveAccount => (a as LiveAccount).live === true;

const n = (v: unknown, fallback = 0) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : fallback;
};
const pct = (v: unknown) => Math.min(100, Math.max(0, n(v)));

const compact = (v: number) => (v >= 1e6 ? `$${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${+(v / 1e3).toFixed(1)}K` : `$${v}`);

export function toLiveAccountView(meta: ApiAccount, overview: ApiOverview | null, risk: ApiRisk | null): LiveAccount {
  const start = n(meta.startingBalance);
  const status = overview?.status ?? meta.status;
  const equity = overview ? n(overview.equity) : start;
  return {
    live: true,
    id: meta.id,
    // Backend accounts have no "PE-n" number, so the last 4 characters of the id are used as the short name.
    name: `Account #PE-${meta.id.slice(-4).toUpperCase()}`,
    details: `${compact(start)} · ${meta.plan?.name ?? meta.stage}`,
    active: status === "ACTIVE" || status === "PASSED",
    breached: status === "BREACHED" || status === "DISABLED",
    stage: meta.stage,
    status,
    // The terminal overrides this with the selected market's oracle price.
    oraclePrice: equity,
    equity,
    availableMargin: overview ? n(overview.availableMargin) : start,
    netRealizedPnl: n(risk?.performance.netRealizedPnl),
    dailyLoss: pct(risk?.usage.dailyUsedPct),
    maxDd: pct(risk?.usage.staticUsedPct),
    profitTarget: pct(risk?.profitTarget.progressPct),
    dailyLossUsed: n(risk?.dailyLoss.lossToday),
    dailyLossLimit: n(risk?.dailyLoss.allowance) || 1,
    maxDdUsed: n(risk?.staticDrawdown.loss),
    maxDdLimit: n(risk?.staticDrawdown.limit) || 1,
    profitMade: n(risk?.profitTarget.profit),
    profitGoal: n(risk?.profitTarget.targetProfit) || 1,
    unrealizedPnl: n(overview?.unrealizedPnl),
    grossExposure: n(overview?.grossExposure),
    positions: overview?.positions ?? [],
  };
}

/* ---------------- Account list ---------------- */

export function useTradingAccounts() {
  const q = useQuery({
    queryKey: ["trading", "accounts"],
    queryFn: () => api<ApiAccount[]>("/trading/accounts"),
    staleTime: 30_000,
    retry: (count, err) => (err as { status?: number }).status !== 401 && count < 1,
  });
  const status: "loading" | "ready" | "unauthorized" | "error" = q.isPending ? "loading" : q.isError ? ((q.error as ApiError).status === 401 ? "unauthorized" : "error") : "ready";
  return { metas: q.data ?? [], status };
}

/* ---------------- Live account stream (+ REST fallback) ---------------- */

const mergeFills = (incoming: ApiFill[], prev: ApiFill[]) => {
  const map = new Map<string, ApiFill>();
  [...incoming, ...prev].forEach((f) => map.set(f.id, f));
  return [...map.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 200);
};

export function useAccountStream(accountId: string | null) {
  const [overview, setOverview] = useState<ApiOverview | null>(null);
  const [orders, setOrders] = useState<ApiOrder[]>([]);
  const [fills, setFills] = useState<ApiFill[]>([]);
  const [socketUp, setSocketUp] = useState(false);

  const pull = useCallback(async () => {
    if (!accountId) return;
    const base = `/trading/accounts/${accountId}`;
    try {
      const [ov, ord, fl] = await Promise.all([api<ApiOverview>(base), api<unknown[]>(`${base}/orders?active=true&limit=100`), api<unknown[]>(`${base}/fills`)]);
      setOverview(ov);
      setOrders(ord.map((o) => withSymbol<ApiOrder>(o)));
      setFills((prev) => mergeFills(fl.map((f) => withSymbol<ApiFill>(f)), prev));
    } catch {
      // Keep the last good state; the next tick retries.
    }
  }, [accountId]);

  // Socket: one subscription per selected account.
  useEffect(() => {
    setOverview(null);
    setOrders([]);
    setFills([]);
    setSocketUp(false);
    if (!accountId) return;

    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    let closed = false;

    const connect = () => {
      ws = new WebSocket(`${env.NEXT_PUBLIC_WS_URL}/ws/account`);
      ws.onopen = () => {
        setSocketUp(true);
        ws?.send(JSON.stringify({ op: "subscribe", accountId }));
        ping = setInterval(() => ws?.send(JSON.stringify({ op: "ping" })), 25_000);
      };
      ws.onmessage = (e) => {
        try {
          const m = JSON.parse(e.data as string);
          if (m.accountId && m.accountId !== accountId) return;
          if (m.type === "account") setOverview(m.account as ApiOverview);
          if (m.type === "orders") setOrders((m.orders as unknown[]).map((o) => withSymbol<ApiOrder>(o)));
          if (m.type === "fills") setFills((prev) => mergeFills(m.fills as ApiFill[], prev));
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        setSocketUp(false);
        clearInterval(ping);
        if (!closed) retry = setTimeout(connect, 3000);
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(ping);
      ws?.close();
    };
  }, [accountId]);

  // REST: one pull at once (first paint does not wait for the socket) and a 2 s poll only while the socket is down
  // (for example when the backend runs on a host without WebSocket support).
  useEffect(() => {
    if (!accountId) return;
    void pull();
    if (socketUp) return;
    const t = setInterval(() => void pull(), 2000);
    return () => clearInterval(t);
  }, [accountId, socketUp, pull]);

  return { overview, orders, fills, refresh: pull };
}

/* ---------------- Risk, history, funding, market rules ---------------- */

export function useRisk(accountId: string | null) {
  return useQuery({
    queryKey: ["trading", "risk", accountId],
    queryFn: () => api<ApiRisk>(`/trading/accounts/${accountId}/risk`),
    enabled: !!accountId,
    refetchInterval: 5000,
    retry: false,
  });
}

/** All orders (open and finished) for the Order history tab. `signal` changes whenever the live orders / fills change. */
export function useOrderHistory(accountId: string | null, signal: string) {
  const q = useQuery({
    queryKey: ["trading", "orders", accountId],
    queryFn: async () => (await api<unknown[]>(`/trading/accounts/${accountId}/orders?limit=200`)).map((o) => withSymbol<ApiOrder>(o)),
    enabled: !!accountId,
    refetchInterval: 10_000,
    retry: false,
  });
  const { refetch } = q;
  useEffect(() => {
    if (accountId) void refetch();
  }, [signal, accountId, refetch]);
  return q.data ?? [];
}

export function useFundingHistory(accountId: string | null) {
  const q = useQuery({
    queryKey: ["trading", "funding", accountId],
    queryFn: async () => (await api<{ payments: unknown[] }>(`/trading/accounts/${accountId}/funding`)).payments.map((p) => withSymbol<ApiFunding>(p)),
    enabled: !!accountId,
    refetchInterval: 60_000,
    retry: false,
  });
  return q.data ?? [];
}

export type MarketRules = { sizeStep: number; priceTick: number; minSize: number; minNotionalUsd: number };

/** Lot / tick rules per symbol, from the same markets list the terminal already loads. */
export function useMarketRules(symbol: string): MarketRules | null {
  const q = useQuery({
    queryKey: ["terminal", "market-rules"],
    queryFn: () => api<{ markets: { symbol: string; sizeStep: string; priceTick: string; minSize: string; minNotionalUsd: string }[] }>("/terminal/markets"),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const m = q.data?.markets.find((x) => x.symbol === symbol);
  return useMemo(() => (m ? { sizeStep: n(m.sizeStep), priceTick: n(m.priceTick), minSize: n(m.minSize), minNotionalUsd: n(m.minNotionalUsd) } : null), [m]);
}

/** Decimal places of a step such as 0.0001 -> 4. */
export const decimalsOf = (step: number) => {
  const s = step.toString();
  if (s.includes("e-")) return Number(s.split("e-")[1]);
  return s.includes(".") ? s.split(".")[1].length : 0;
};

/** Largest multiple of `step` that is not above `value`, as a decimal string the backend accepts. */
export const floorToStep = (value: number, step: number) => {
  if (!(step > 0)) return String(value);
  return (Math.floor(value / step + 1e-9) * step).toFixed(decimalsOf(step));
};

/* ---------------- Order preview (server calculation of the ticket) ---------------- */

export type OrderPreview = {
  status: "READY" | "BLOCKED";
  notionalUsd?: string;
  initialMargin?: string;
  estimatedFee?: string;
  maxNotionalUsd?: string | null;
  rejection?: { code: string; message: string } | null;
};

export type PreviewBody = { symbol: string; side: "BUY" | "SELL"; type: "MARKET" | "LIMIT"; size: string; leverage: number; limitPrice?: string; reduceOnly: boolean };

/** Debounced server preview; `null` while there is nothing to preview or the call fails (the form then keeps its local numbers). */
export function useOrderPreview(accountId: string | null, body: PreviewBody | null) {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const key = body ? JSON.stringify(body) : "";
  useEffect(() => {
    setPreview(null);
    if (!accountId || !key) return;
    let alive = true;
    const t = setTimeout(() => {
      api<OrderPreview>(`/trading/accounts/${accountId}/orders/preview`, { method: "POST", body: JSON.parse(key) })
        .then((p) => alive && setPreview(p))
        .catch(() => alive && setPreview(null));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [accountId, key]);
  return preview;
}

/* ---------------- Actions ---------------- */

const idem = () => ({ "Idempotency-Key": crypto.randomUUID() });

export type PlaceOrderBody = {
  symbol: string;
  side: "BUY" | "SELL";
  type: "MARKET" | "LIMIT" | "TAKE_PROFIT" | "STOP_LOSS";
  size?: string;
  closePosition?: boolean;
  limitPrice?: string;
  triggerPrice?: string;
  leverage: number;
  reduceOnly?: boolean;
};

export type PlaceOrderResult = { order: ApiOrder; fills: { price: string; size: string }[]; duplicate?: boolean };

export const placeOrder = (accountId: string, body: PlaceOrderBody) =>
  api<PlaceOrderResult>(`/trading/accounts/${accountId}/orders`, { method: "POST", body, headers: idem() });

export const cancelAllOrders = (accountId: string) => api<{ canceled: number }>(`/trading/accounts/${accountId}/orders`, { method: "DELETE" });

export const closePosition = (accountId: string, symbol: string) =>
  api<unknown>(`/trading/accounts/${accountId}/positions/${encodeURIComponent(symbol)}/close`, { method: "POST", body: {}, headers: idem() });

/** One readable line for any failed call (backend message + request id for support). */
export function errorText(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 401) return "Please sign in to trade.";
    return e.requestId ? `${e.message} (ref ${e.requestId.slice(0, 8)})` : e.message;
  }
  return "Could not reach the trading server. Try again.";
}