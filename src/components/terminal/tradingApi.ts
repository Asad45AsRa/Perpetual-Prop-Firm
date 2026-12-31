"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
 *   funding      GET  /trading/accounts/:id/funding
 *   preview      POST /trading/accounts/:id/orders/preview (server fee, margin, max size, binding rule)
 *   cancel one   DELETE /trading/accounts/:id/orders/:orderId
 *   close all    POST /trading/accounts/:id/positions/close-all
 *   performance  GET  /trading/accounts/:id/performance   (win rate, profit factor, streaks, daily net)
 *   risk events  GET  /trading/accounts/:id/risk-events, breach review GET / POST /trading/accounts/:id/breach-review
 * NEXT_PUBLIC_API_URL must include the API prefix, for example http://localhost:4000/api/v1
 * Decimals travel as strings; they are parsed to numbers only for display.
 */

/* ---------------- Backend payload types ---------------- */

type AccountStatus = "ACTIVE" | "PASSED" | "BREACHED" | "DISABLED";
export type ApiAccount = { id: string; stage: "CHALLENGE" | "FUNDED"; status: AccountStatus; startingBalance: string; plan?: { name: string; productKey?: string | null } | null; createdAt: string; sourceAccountId?: string | null; /** A payout of this account is requested and not paid yet */ payoutPhase?: boolean; /** Set when this funded account passed its challenge on the same account */ challengeHistory?: { passedAt: string; finalBalance: string } | null };

/** Account number shown everywhere ("PE-6D94"). A funded account made from a challenge keeps the challenge's number:
 * new promotions happen in place (same id), older ones point back through sourceAccountId. */
export const accountNo = (a: { id: string; sourceAccountId?: string | null }) => `PE-${(a.sourceAccountId ?? a.id).slice(-4).toUpperCase()}`;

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
  /** Approximate cross-margin estimate; null when the backend cannot trust one. */
  liquidationPrice?: string | null;
  /** Start of the current position epoch (adding keeps it, a reversal starts a new one). */
  openedAt?: string | null;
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
  marginUsed?: string;
  reservedMargin?: string;
  freeMargin?: string;
  maintenanceMargin?: string;
  grossExposure: string;
  grossExposureLimit?: string;
  grossExposureMultiple?: number;
  /** Gross exposure is above the cap: new exposure is blocked, reducing is allowed. */
  overCap?: boolean;
  positionMode?: "ONE_WAY" | "HEDGE";
  positions: ApiPosition[];
};

export type ApiOrder = {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  type: "MARKET" | "LIMIT" | "STOP_MARKET" | "STOP_LIMIT" | "TAKE_PROFIT" | "STOP_LOSS";
  status: "NEW" | "PARTIALLY_FILLED" | "FILLED" | "CANCELED" | "REJECTED";
  /** Detailed lifecycle: an expired order has status CANCELED and lifecycle EXPIRED. */
  lifecycle?: string | null;
  cancelReason?: string | null;
  exitExecution?: "MARKET" | "LIMIT" | null;
  size: string;
  filledSize: string;
  /** Live quantity it would work now: a whole-position TP / SL follows the current position size (REG-02). */
  effectiveSize?: string;
  limitPrice: string | null;
  avgFillPrice?: string | null;
  triggerPrice: string | null;
  reduceOnly: boolean;
  closePosition: boolean;
  rejectReason?: string | null;
  leverage?: number;
  postOnly?: boolean;
  expiresAt?: string | null;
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
  statusReason?: string | null;
  /** False while a mark of an open position is stale: the account is not evaluated then (no breach, no pass). */
  feedHealthy?: boolean;
  startingBalance?: string;
  balance?: string;
  equity?: string;
  unrealizedPnl?: string;
  ruleVersion?: string | number;
  breach?: { eventId: string; type: string; at: string; reviewDeadline: string; review: { id: string; status: string; requestedAt: string } | null } | null;
  usage: { level?: "SAFE" | "CAUTION" | "WARNING" | "CRITICAL" | "BREACHED"; usedPct?: string; dailyUsedPct: string; staticUsedPct: string; bindingRule?: string };
  dailyLoss: { ratePct?: string; dayStartBalance?: string; allowance: string; floor?: string; room?: string; lossToday: string; lastResetAt?: string | null };
  staticDrawdown: { ratePct?: string; limit: string; floor?: string; room?: string; loss: string };
  effectiveFloor?: string;
  bindingRule?: string;
  riskRoom?: string;
  profitTarget: {
    enabled?: boolean;
    ratePct?: string;
    /** Official: eligible closed net / target, 0 to 100. */
    progressPct: string;
    /** If every open position were closed now. */
    projectedProgressPct?: string;
    projectedRemaining?: string;
    eligibleClosedNet?: string;
    profit: string;
    targetProfit: string;
    targetBalance?: string;
    estimatedExitFees?: string;
    netProjected?: string;
    remaining?: string;
    minTradingDays?: number;
    tradingDays?: number;
  };
  exposure?: { gross: string; limit: string; multiple: number; overCap: boolean };
  margin?: { used: string; reserved: string; free: string; available: string; maintenance: string };
  performance: { fills?: number; realizedPnl?: string; fees?: string; netRealizedPnl: string; winningCloses?: number; losingCloses?: number; winRatePct?: string | null; tradingDays?: number };
};

/** The REST list returns `market: { symbol }`, the socket returns `symbol`; both end up as `symbol`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const withSymbol = <T extends { symbol?: string }>(row: any): T => ({ ...row, symbol: row.symbol ?? row.market?.symbol ?? "" });

/* ---------------- Terminal account (what AccountBar / OrderForm already render) ---------------- */

export type LiveAccount = TerminalAccount & {
  live: true;
  /** Free demo account (virtual money) */
  demo: boolean;
  stage: string;
  status: AccountStatus;
  unrealizedPnl: number;
  grossExposure: number;
  positions: ApiPosition[];
  overCap: boolean;
  grossExposureMultiple: number;
  /** False while a mark of an open position is stale (the account is not evaluated then). */
  feedHealthy: boolean;
  breachType: string | null;
  statusReason: string | null;
  riskLevel: string | null;
  /** A demo that reached its profit target (it ends there: demos have no funded stage) */
  demoPassed: boolean;
  /** Account summary: room left before each limit, the limits as % of the account, profit still to go, margin split. */
  dailyLossRoom: number;
  dailyLossRatePct: number;
  maxDdRoom: number;
  maxDdRatePct: number;
  profitRatePct: number;
  profitRemaining: number;
  /** Profit-target progress if every open position were closed now (official progress uses closed results only). */
  profitProjectedPct: number;
  marginUsed: number;
  reservedMargin: number;
  /** A payout of the trader is waiting to be paid: the backend refuses new orders on every account until it is paid. */
  payoutLocked: boolean;
};

export const isLive = (a: TerminalAccount | LiveAccount): a is LiveAccount => (a as LiveAccount).live === true;

const n = (v: unknown, fallback = 0) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : fallback;
};
const pct = (v: unknown) => Math.min(100, Math.max(0, n(v)));

const compact = (v: number) => (v >= 1e6 ? `$${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${+(v / 1e3).toFixed(1)}K` : `$${v}`);

export function toLiveAccountView(meta: ApiAccount, overview: ApiOverview | null, risk: ApiRisk | null, payoutPending = false): LiveAccount {
  const start = n(meta.startingBalance);
  const status = overview?.status ?? meta.status;
  const equity = overview ? n(overview.equity) : n(risk?.equity, start);
  // Loss rooms are equity minus a floor; the floors only move at the daily reset, so they are applied to the SAME live
  // equity the summary shows (one coherent snapshot instead of a socket equity next to an older REST room).
  const dailyFloor = risk?.dailyLoss.floor != null ? n(risk.dailyLoss.floor) : null;
  const staticFloor = risk?.staticDrawdown.floor != null ? n(risk.staticDrawdown.floor) : null;
  const dayStart = risk?.dailyLoss.dayStartBalance != null ? n(risk.dailyLoss.dayStartBalance) : null;
  const dailyAllowance = n(risk?.dailyLoss.allowance) || 1;
  const ddLimit = n(risk?.staticDrawdown.limit) || 1;
  const dailyUsed = dayStart !== null ? Math.max(0, dayStart - equity) : n(risk?.dailyLoss.lossToday);
  const ddUsed = Math.max(0, start - equity);
  return {
    live: true,
    id: meta.id,
    // Backend accounts have no "PE-n" number, so the last 4 characters of the id are used as the short name.
    name: `${meta.plan?.productKey === "DEMO" ? "Demo" : "Account"} #${accountNo(meta)}`,
    details: `${compact(start)} · ${meta.plan?.name ?? meta.stage}`,
    demo: meta.plan?.productKey === "DEMO",
    // A passed demo is finished (no funded stage), so it is not active
    active: status === "ACTIVE" || (status === "PASSED" && meta.plan?.productKey !== "DEMO"),
    demoPassed: status === "PASSED" && meta.plan?.productKey === "DEMO",
    breached: status === "BREACHED" || status === "DISABLED",
    stage: meta.stage,
    status,
    balance: overview ? n(overview.balance) : n(risk?.balance, start),
    equity,
    availableMargin: overview ? n(overview.availableMargin) : start,
    netRealizedPnl: n(risk?.performance.netRealizedPnl),
    dailyLoss: pct((dailyUsed / dailyAllowance) * 100),
    maxDd: pct((ddUsed / ddLimit) * 100),
    profitTarget: pct(risk?.profitTarget.progressPct),
    dailyLossUsed: dailyUsed,
    dailyLossLimit: dailyAllowance,
    maxDdUsed: ddUsed,
    maxDdLimit: ddLimit,
    // Official basis: eligible closed net (can be negative); floating P&L is not profit-target progress
    profitMade: n(risk?.profitTarget.eligibleClosedNet ?? risk?.profitTarget.profit),
    profitGoal: n(risk?.profitTarget.targetProfit) || 1,
    profitTargetEnabled: risk?.profitTarget.enabled !== false,
    unrealizedPnl: n(overview?.unrealizedPnl),
    grossExposure: n(overview?.grossExposure),
    positions: overview?.positions ?? [],
    overCap: overview?.overCap ?? risk?.exposure?.overCap ?? false,
    grossExposureMultiple: overview?.grossExposureMultiple ?? risk?.exposure?.multiple ?? 10,
    feedHealthy: risk?.feedHealthy !== false,
    breachType: risk?.breach?.type ?? null,
    statusReason: risk?.statusReason ?? null,
    riskLevel: risk?.usage.level ?? null,
    dailyLossRoom: dailyFloor !== null ? equity - dailyFloor : n(risk?.dailyLoss.room),
    dailyLossRatePct: n(risk?.dailyLoss.ratePct),
    maxDdRoom: staticFloor !== null ? equity - staticFloor : n(risk?.staticDrawdown.room),
    maxDdRatePct: n(risk?.staticDrawdown.ratePct),
    profitRatePct: n(risk?.profitTarget.ratePct),
    profitRemaining: n(risk?.profitTarget.remaining),
    profitProjectedPct: pct(risk?.profitTarget.projectedProgressPct ?? risk?.profitTarget.progressPct),
    marginUsed: n(overview?.marginUsed ?? risk?.margin?.used),
    reservedMargin: n(overview?.reservedMargin ?? risk?.margin?.reserved),
    payoutLocked: payoutPending || !!meta.payoutPhase,
    challengePassed: !!meta.challengeHistory,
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
    const t = setInterval(() => void pull(), 10_000);
    return () => clearInterval(t);
  }, [accountId, socketUp, pull]);

  return { overview, orders, fills, socketUp, refresh: pull };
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

/**
 * Chart B / S markers: every execution of the selected account on the selected market (history from GET /fills?symbol=),
 * merged with the live socket fills so a new execution shows at once. Closed positions keep their markers.
 * Deduplicated by fill id; the history is re-read after a socket reconnect so fills missed while offline are backfilled.
 * shortcut: the newest 2000 fills per market are loaded; add range paging if an account ever trades more on one market.
 */
export function useChartFills(accountId: string | null, symbol: string, liveFills: ApiFill[], socketUp = false) {
  const q = useQuery({
    queryKey: ["trading", "chart-fills", accountId, symbol],
    queryFn: async () => (await api<unknown[]>(`/trading/accounts/${accountId}/fills?symbol=${encodeURIComponent(symbol)}&limit=2000`)).map((f) => withSymbol<ApiFill>(f)),
    enabled: !!accountId && !!symbol,
    staleTime: 60_000,
    retry: false,
  });
  const { refetch } = q;
  const wasUp = useRef(socketUp);
  useEffect(() => {
    if (socketUp && !wasUp.current && accountId && symbol) void refetch();
    wasUp.current = socketUp;
  }, [socketUp, accountId, symbol, refetch]);
  return useMemo(() => {
    if (!accountId) return [];
    const map = new Map<string, ApiFill>();
    [...(q.data ?? []), ...liveFills.filter((f) => f.symbol === symbol)].forEach((f) => map.set(f.id, f));
    return [...map.values()];
  }, [accountId, symbol, q.data, liveFills]);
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
  feedStatus?: "LIVE" | "DELAYED" | "PAUSED";
  markPrice?: string;
  referencePrice?: string;
  liquidity?: "MAKER" | "TAKER";
  size?: string;
  notionalUsd?: string;
  openNotionalUsd?: string;
  closeNotionalUsd?: string;
  leverage?: number;
  /** min(market maximum, plan maximum): the highest leverage this account may select on this market. */
  maxLeverage?: number;
  initialMargin?: string;
  pendingMargin?: string;
  feeRate?: string;
  estimatedFee?: string;
  balanceAfterFee?: string;
  marginCapacity?: string;
  effectiveFloor?: string;
  /** Equity above the effective (daily / static) floor, before and after the entry fee. */
  riskRoom?: string;
  riskRoomAfterFee?: string;
  grossExposure?: string;
  grossExposureLimit?: string;
  /** Largest valid notional of a NEW entry right now, and the rule that sets it. */
  maxNotionalUsd?: string | null;
  binding?: { code: string; message: string } | null;
  rejection?: { code: string; message: string; details?: { issues?: string[] } } | null;
  note?: string;
  /** Send back as expectedAccountVersion when the order is confirmed. */
  accountVersion?: number;
  /** Actionable capacity: 0 on a locked / breached / unverified account (the legacy maxNotionalUsd is theoretical). */
  capacity?: { maxNotionalUsd: string; maxQty: string; theoreticalNotionalUsd: string; binding?: unknown; buttons?: { pct: number; size: string }[] };
  maxQty?: string;
};

/** TP / SL sent with an entry order. LIMIT legs need a limit price (minimum sell for a long, maximum buy for a short). */
export type BracketLeg = { type: "MARKET" | "LIMIT"; trigger: string; limit?: string };
export type Bracket = { takeProfit?: BracketLeg; stopLoss?: BracketLeg };

export type PreviewBody = {
  symbol: string;
  side: "BUY" | "SELL";
  type: "MARKET" | "LIMIT" | "STOP_MARKET" | "STOP_LIMIT";
  triggerPrice?: string;
  /** Send ONE of size / notionalUsd / marginUsd (the backend refuses more than one). */
  size?: string;
  notionalUsd?: string;
  marginUsd?: string;
  leverage: number;
  limitPrice?: string;
  reduceOnly: boolean;
  postOnly?: boolean;
  bracket?: Bracket;
};

/** Debounced server preview; `null` while there is nothing to preview or the call fails (the form then keeps its local numbers). */
export function useOrderPreview(accountId: string | null, body: PreviewBody | null, refreshKey = 0) {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [tick, setTick] = useState(0);
  const key = body ? JSON.stringify(body) : "";
  useEffect(() => {
    setPreview(null);
  }, [accountId, key]);
  // Capacity moves with prices and account events: refresh every 5 s while a ticket is open
  useEffect(() => {
    if (!accountId || !key) return;
    const t = setInterval(() => setTick((v) => v + 1), 5_000);
    return () => clearInterval(t);
  }, [accountId, key]);
  useEffect(() => {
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
  }, [accountId, key, tick, refreshKey]);
  return preview;
}

/* ---------------- Actions ---------------- */

const idem = () => ({ "Idempotency-Key": crypto.randomUUID() });

export type LimitExpiry = "GTC" | "5m" | "1h" | "24h" | "30d";
export const LIMIT_EXPIRIES: readonly LimitExpiry[] = ["GTC", "5m", "1h", "24h", "30d"];

export type PlaceOrderBody = {
  symbol: string;
  side: "BUY" | "SELL";
  type: "MARKET" | "LIMIT" | "STOP_MARKET" | "STOP_LIMIT" | "TAKE_PROFIT" | "STOP_LOSS";
  size?: string;
  closePosition?: boolean;
  limitPrice?: string;
  triggerPrice?: string;
  leverage: number;
  reduceOnly?: boolean;
  postOnly?: boolean;
  /** Resting LIMIT orders only: the server cancels the order after this time (GTC = never). */
  expiry?: LimitExpiry;
  /** TAKE_PROFIT / STOP_LOSS child: MARKET (default) or LIMIT (needs limitPrice). */
  exitExecution?: "MARKET" | "LIMIT";
  /** TP / SL of an entry order: validated with the entry (an invalid setup refuses the whole order), armed once it fills. */
  bracket?: Bracket;
  /** Optimistic locks of the confirmed ticket: the server refuses instead of resizing when capacity changed. */
  expectedAccountVersion?: number;
  expectedMaxQty?: string;
};

export type PlaceOrderResult = { order: ApiOrder; fills: { price: string; size: string }[]; duplicate?: boolean };

export const placeOrder = (accountId: string, body: PlaceOrderBody) =>
  api<PlaceOrderResult>(`/trading/accounts/${accountId}/orders`, { method: "POST", body, headers: idem() });

export const cancelAllOrders = (accountId: string) => api<{ canceled: number }>(`/trading/accounts/${accountId}/orders`, { method: "DELETE" });

export const cancelOrder = (accountId: string, orderId: string) => api<unknown>(`/trading/accounts/${accountId}/orders/${orderId}`, { method: "DELETE" });

export const modifyOrder = (accountId: string, orderId: string, body: { size?: string; limitPrice?: string; triggerPrice?: string; exitExecution?: "MARKET" | "LIMIT" }) =>
  api<unknown>(`/trading/accounts/${accountId}/orders/${orderId}`, { method: "PATCH", body });

export const closePosition = (accountId: string, symbol: string, size?: string) =>
  api<unknown>(`/trading/accounts/${accountId}/positions/${encodeURIComponent(symbol)}/close`, { method: "POST", body: size ? { size } : {}, headers: idem() });

export type CloseAllResult = { results: { symbol: string; side: "LONG" | "SHORT"; closed: string; remaining: string; error?: { code: string; message: string } }[] };

export const closeAllPositions = (accountId: string, side?: "LONG" | "SHORT") =>
  api<CloseAllResult>(`/trading/accounts/${accountId}/positions/close-all`, { method: "POST", body: side ? { side } : {} });

/* ---------------- Performance, risk history, breach review ---------------- */

export type ApiPerformance = {
  accountId: string;
  sampledFills: number;
  totalFills: number;
  truncated: boolean;
  fills: number;
  closes: number;
  wins: number;
  losses: number;
  winRatePct: string | null;
  grossProfit: string;
  grossLoss: string;
  profitFactor: string | null;
  averageWin: string | null;
  averageLoss: string | null;
  payoffRatio: string | null;
  expectancy: string | null;
  largestWin: string;
  largestLoss: string;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  currentStreak: { type: "WIN" | "LOSS" | "NONE"; length: number };
  totalFees: string;
  netRealizedPnl: string;
  maxRealizedDrawdown: string;
  maxRealizedDrawdownPct: string | null;
  tradingDays: number;
  profitableDays: number;
  bestDay: { date: string; net: string } | null;
  worstDay: { date: string; net: string } | null;
  daily: { date: string; net: string; fills: number; cumulative: string }[];
};

/** Closed trades rebuilt by the backend from every fill: real open time, duration, entry + exit fees, funding by quantity. */
export type ApiTrade = {
  id: string;
  symbol: string;
  side: "LONG" | "SHORT";
  size: string;
  entryPrice: string;
  exitPrice: string;
  openedAt: string | null;
  closedAt: string;
  durationSec: number | null;
  gross: string;
  fees: string;
  funding: string;
  net: string;
};

export type ApiTradeHistory = {
  asOf: string;
  trades: ApiTrade[];
  /** Ledger balance at the end of each UTC day (last point = current booked balance). */
  balanceSeries: { date: string; time: string; balance: string }[];
  totals: {
    startingBalance: string;
    balance: string;
    grossRealizedPnl: string;
    fees: string;
    netTradingResult: string;
    funding: string;
    ledgerResult: string;
    otherAdjustments: string;
    openPositionFees: string;
    openPositionFunding: string;
  };
};

export function useTradeHistory(accountId: string | null) {
  return useQuery({
    queryKey: ["trading", "trades", accountId],
    queryFn: () => api<ApiTradeHistory>(`/trading/accounts/${accountId}/trades`),
    enabled: !!accountId,
    refetchInterval: 15_000,
    retry: false,
  });
}

export function usePerformance(accountId: string | null) {
  return useQuery({
    queryKey: ["trading", "performance", accountId],
    queryFn: () => api<ApiPerformance>(`/trading/accounts/${accountId}/performance`),
    enabled: !!accountId,
    refetchInterval: 15_000,
    retry: false,
  });
}

/** Newest fills of the account (the backend returns the latest 50). */
export function useAccountFills(accountId: string | null) {
  return useQuery({
    queryKey: ["trading", "fills", accountId],
    queryFn: async () => (await api<unknown[]>(`/trading/accounts/${accountId}/fills`)).map((f) => withSymbol<ApiFill>(f)),
    enabled: !!accountId,
    refetchInterval: 15_000,
    retry: false,
  });
}

export type ApiRiskEvent = { id: string; type: string; details: unknown; createdAt: string };

export function useRiskEvents(accountId: string | null, limit = 25) {
  return useQuery({
    queryKey: ["trading", "risk-events", accountId, limit],
    queryFn: () => api<{ items: ApiRiskEvent[]; nextBefore: string | null }>(`/trading/accounts/${accountId}/risk-events?limit=${limit}`),
    enabled: !!accountId,
    refetchInterval: 30_000,
    retry: false,
  });
}

export type ApiBreachReview = {
  breachEventId: string;
  breachedAt: string;
  deadlineAt: string;
  review: { id: string; status: "OPEN" | "APPROVED" | "REJECTED"; reason: string; requestedAt: string; resolutionNote?: string | null } | null;
} | null;

export function useBreachReview(accountId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["trading", "breach-review", accountId],
    queryFn: () => api<ApiBreachReview>(`/trading/accounts/${accountId}/breach-review`),
    enabled: !!accountId && enabled,
    retry: false,
  });
}

export const requestBreachReview = (accountId: string, reason: string) =>
  api<unknown>(`/trading/accounts/${accountId}/breach-review`, { method: "POST", body: { reason } });

/* ---------------- Error messages ---------------- */

/** Stable backend error codes (docs/trading-engine.md section 4) mapped to short, readable lines. The backend message is the fallback. */
const CODE_TEXT: Record<string, string> = {
  MARKET_FEED_STALE: "Prices are delayed, trading is paused for a moment. Try again shortly.",
  MARKET_DISABLED: "This market is not available for trading.",
  MARKET_CLOSE_ONLY: "This market only accepts orders that reduce a position.",
  MARKET_PRICE_DIVERGENCE: "New positions are paused: the order book and mark price disagree.",
  TRADING_PAUSED: "Trading is paused.",
  ACCOUNT_NOT_ACTIVE: "This account is not active, so it cannot trade.",
  INVALID_LOT: "Size does not fit the market lot step.",
  INVALID_TICK: "Price does not fit the market tick size.",
  BELOW_MIN_NOTIONAL: "Order value is below the market minimum.",
  LEVERAGE_CAP: "Leverage is above the maximum for this market or plan.",
  INSUFFICIENT_MARGIN: "Not enough available margin for this order.",
  GROSS_EXPOSURE_CAP: "Total exposure would go above the account limit.",
  POSITION_CAP: "This would go above the position limit of the market.",
  LIQUIDITY_GUARD: "Order is too large for the visible liquidity.",
  LIQUIDITY_UNAVAILABLE: "Order book depth is not available yet.",
  VISIBLE_BOOK_TOO_THIN: "The order book is too thin for this size.",
  OPEN_SLIPPAGE_EXCEEDED: "Price moved too far while filling. Try a smaller size or a limit order.",
  POST_ONLY_WOULD_TAKE: "A post-only order would fill immediately.",
  REDUCE_ONLY: "A reduce-only order must reduce an open position.",
  REDUCE_ONLY_EXCESS: "Reduce-only size is larger than the open position.",
  NO_POSITION: "There is no open position to close.",
  OPEN_ORDER_LIMIT: "Too many open orders.",
  OPEN_POSITION_LIMIT: "Too many open positions.",
  EXIT_LEG_LIMIT: "Too many TP / SL orders on this position.",
  EXIT_SIZE_EXCEEDS_POSITION: "TP / SL size is larger than the position.",
  WOULD_BREACH: "This order would take the account to its daily or max drawdown limit.",
  INVALID_TP_SL: "The take-profit / stop-loss setup is invalid, so the order was not placed.",
  CAPACITY_CHANGED: "Your available capacity changed since the preview. Review the new maximum and confirm again.",
  ORDER_CAPACITY_EXCEEDED: "The order is larger than the maximum you confirmed. It was not resized.",
  ACCOUNT_VERSION_CHANGED: "Your account changed since this ticket was shown. Review the order and confirm again.",
  RESIDUAL_BELOW_MIN: "This partial close would leave less than the market minimum open. Close the whole position instead.",
  PRICE_PROTECTION_EXCEEDED: "The order cannot fill within the 0.5% price protection. Nothing was executed.",
  ORDER_ALREADY_FILLED: "This order is already filled.",
  ORDER_NOT_ACTIVE: "This order is no longer active.",
  IDEMPOTENCY_KEY_REQUIRED: "Order could not be sent safely. Reload the page and try again.",
  RATE_LIMITED: "Too many requests. Wait a second and try again.",
};

const ISSUE_TEXT: Record<string, string> = {
  TP_DIRECTION_INVALID: "take profit is on the wrong side of the entry",
  SL_DIRECTION_INVALID: "stop loss is on the wrong side of the entry",
  LIMIT_REQUIRED: "a limit exit needs a limit price",
  LIMIT_NOT_ALLOWED_FOR_MARKET: "a market exit has no limit price",
  TRIGGER_NOT_POSITIVE: "the trigger must be above 0",
  INVALID_TICK: "price does not fit the tick size",
};
/** "TAKE_PROFIT:TP_DIRECTION_INVALID" -> "TP: take profit is on the wrong side of the entry." */
export const bracketIssueText = (issues: string[]) =>
  [...new Set(issues)].map((i) => {
    const [kind, code] = i.split(":");
    return `${kind === "TAKE_PROFIT" ? "TP" : kind === "STOP_LOSS" ? "SL" : kind}: ${ISSUE_TEXT[code] ?? code?.toLowerCase().replace(/_/g, " ")}.`;
  }).join(" ");

/** One readable line for any failed call (backend message + request id for support). */
export function errorText(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 401) return "Please sign in to trade.";
    const issues = (e.details as { issues?: string[] } | undefined)?.issues;
    const text = ((e.code && CODE_TEXT[e.code]) || e.message) + (issues?.length ? ` ${bracketIssueText(issues)}` : "");
    return e.requestId ? `${text} (ref ${e.requestId.slice(0, 8)})` : text;
  }
  return "Could not reach the trading server. Try again.";
}