"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { env } from "@/lib/env";
import { setMarketLogo, type Candle, type ChartInterval, type Market } from "./data";

/*
 * Terminal market data from OUR backend (it talks to Hyperliquid; the browser never does):
 *   markets  GET /api/v1/terminal/markets                         + WS "price"   (every symbol)
 *   book     GET /api/v1/terminal/markets/:symbol/book?depth&group + WS "book"    (selected symbol)
 *   trades   GET /api/v1/terminal/markets/:symbol/trades?limit     + WS "trades"  (selected symbol)
 *   candles  GET /api/v1/terminal/markets/:symbol/candles?interval + WS "candles" (selected symbol + interval)
 * WS endpoint: /ws/market, frames {op:"subscribe"|"unsubscribe", symbols, channels, interval?, depth?, group?}
 */

/* ---------------- Shared socket ---------------- */

/** Opens /ws/market, sends `frames` on every (re)connect, hands parsed messages to `onMessage`. Returns a closer. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function marketSocket(frames: object[], onMessage: (m: any) => void) {
  let ws: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const connect = () => {
    ws = new WebSocket(`${env.NEXT_PUBLIC_WS_URL}/ws/market`);
    ws.onopen = () => frames.forEach((f) => ws?.send(JSON.stringify(f)));
    ws.onmessage = (e) => {
      try {
        onMessage(JSON.parse(e.data as string));
      } catch {
        // ignore malformed frames
      }
    };
    // Simple fixed back-off after a drop.
    ws.onclose = () => {
      if (!closed) retry = setTimeout(connect, 3000);
    };
  };
  connect();
  return () => {
    closed = true;
    clearTimeout(retry);
    ws?.close();
  };
}

/* ---------------- Candles ---------------- */

/** Terminal buttons use D / W; the backend (Hyperliquid) uses 1d / 1w. */
export const API_INTERVAL: Record<ChartInterval, string> = { "5m": "5m", "15m": "15m", "1h": "1h", D: "1d", W: "1w" };

type CandleRow = { t: number; T: number; o: string; h: string; l: string; c: string; v: string; n: number };

/** Backend row (ms, string prices) -> chart candle (seconds, numbers). */
export const toCandle = (r: CandleRow): Candle => ({ time: Math.floor(r.t / 1000), open: +r.o, high: +r.h, low: +r.l, close: +r.c, volume: +r.v });

/** How many historical candles the chart asks the backend for. */
export const CANDLE_LIMIT = 500;

/**
 * Historical candles from the backend. The chart library needs strictly increasing times and real numbers,
 * so rows are sorted, de-duplicated and checked here. There is NO sample data: if the backend cannot
 * deliver, `error` is set and the chart says so.
 */
export function useCandles(symbol: string, interval: ChartInterval) {
  return useQuery({
    queryKey: ["terminal", "candles", symbol, interval],
    queryFn: async () => {
      const res = await api<{ candles: CandleRow[] }>(
        `/terminal/markets/${encodeURIComponent(symbol)}/candles?interval=${API_INTERVAL[interval]}&limit=${CANDLE_LIMIT}`,
      );
      const byTime = new Map<number, Candle>();
      for (const r of res.candles ?? []) {
        const c = toCandle(r);
        if ([c.time, c.open, c.high, c.low, c.close].every(Number.isFinite)) byTime.set(c.time, { ...c, volume: Number.isFinite(c.volume) ? c.volume : 0 });
      }
      return [...byTime.values()].sort((a, b) => a.time - b.time);
    },
    staleTime: 30_000,
    // A refetch would rebuild the chart (and reset the user's zoom); live updates come from the WebSocket.
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    // Network drops, 429 and 5xx (e.g. Hyperliquid hiccup) are retried; 4xx (unknown symbol, bad interval) are not.
    retry: (count, err) => {
      const status = (err as { status?: number }).status;
      return (status === undefined || status === 429 || status >= 500) && count < 3;
    },
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  });
}

/** Live forming candle for one symbol + interval. Calls `onCandle` for every update. */
export function useLiveCandle(symbol: string, interval: ChartInterval, enabled: boolean, onCandle: (c: Candle) => void) {
  const cb = useRef(onCandle);
  useEffect(() => {
    cb.current = onCandle;
  });

  useEffect(() => {
    if (!enabled) return;
    const apiInterval = API_INTERVAL[interval];
    return marketSocket(
      [
        { op: "unsubscribe", channels: ["price"] },
        { op: "subscribe", symbols: [symbol], channels: ["candles"], interval: apiInterval },
      ],
      (m) => {
        if (m.type === "candle" && m.symbol === symbol && m.interval === apiInterval) cb.current(toCandle(m));
      },
    );
  }, [symbol, interval, enabled]);
}

/* ---------------- Prices (every market) ---------------- */

/** One market's live numbers (backend strings parsed to numbers). */
export type LiveTick = {
  price: number;
  mark: number;
  oracle: number;
  /** Fraction per funding period, e.g. 0.0000125 (= 0.00125%). */
  fundingRate: number;
  change24hPct: number;
  volume24hUsd: number;
  openInterestUsd: number;
  nextFundingAt: number | null;
  feedStatus?: string;
  // Only on the REST markets list (not on WS price frames); kept from the first load.
  marketType?: string;
  maxLeverage?: number;
  takerFeeRate?: number;
  bookGroups?: string[];
  /** Logo of the market (REST list only): custom admin logo or the Hyperliquid icon, plus fallback URLs. */
  logoUrl?: string;
  logoFallbacks?: string[];
};

const num = (v: unknown) => (v === null || v === undefined || v === "" ? NaN : Number(v));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toTick(m: any, prev?: LiveTick): LiveTick {
  // Fields missing from a frame keep their previous value.
  const keep = (v: number, old?: number) => (Number.isFinite(v) ? v : (old ?? NaN));
  const price = keep(num(m.price), prev?.price);
  return {
    price,
    mark: keep(num(m.mark), prev?.mark ?? price),
    oracle: keep(num(m.oracle), prev?.oracle ?? price),
    fundingRate: keep(num(m.fundingRate), prev?.fundingRate),
    change24hPct: keep(num(m.change24hPct), prev?.change24hPct),
    volume24hUsd: keep(num(m.volume24hUsd), prev?.volume24hUsd),
    openInterestUsd: keep(num(m.openInterestUsd), prev?.openInterestUsd),
    nextFundingAt: Number.isFinite(num(m.nextFundingAt)) ? num(m.nextFundingAt) : (prev?.nextFundingAt ?? null),
    feedStatus: m.feedStatus ?? prev?.feedStatus,
    marketType: m.marketType ?? prev?.marketType,
    maxLeverage: Number.isFinite(num(m.maxLeverage)) ? num(m.maxLeverage) : prev?.maxLeverage,
    takerFeeRate: Number.isFinite(num(m.takerFeeRate)) ? num(m.takerFeeRate) : prev?.takerFeeRate,
    bookGroups: m.bookGroups ?? prev?.bookGroups,
    logoUrl: typeof m.logoUrl === "string" && m.logoUrl ? m.logoUrl : prev?.logoUrl,
    logoFallbacks: Array.isArray(m.logoFallbacks) ? (m.logoFallbacks as string[]) : prev?.logoFallbacks,
  };
}

export type FeedStatus = "loading" | "ready" | "error";

/**
 * Live prices of every backend market: REST list first (limits, fees, book groups), then WS "price" frames.
 * `status` is "error" when nothing at all arrived from the backend; the REST list is retried every 4 s until it loads.
 */
export function useMarketFeed() {
  const [ticks, setTicks] = useState<Record<string, LiveTick>>({});
  const [restError, setRestError] = useState<string | null>(null);
  const [restDone, setRestDone] = useState(false);
  const [wsSeen, setWsSeen] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      api<{ markets: any[] }>("/terminal/markets")
        .then((r) => {
          if (!alive) return;
          // Remember every logo by symbol, so the small terminal widgets can show it too
          r.markets.forEach((m) => setMarketLogo(m.symbol, m.logoUrl, m.logoFallbacks ?? []));
          setTicks((prev) => ({ ...prev, ...Object.fromEntries(r.markets.map((m) => [m.symbol, toTick(m, prev[m.symbol])])) }));
          setRestError(null);
          setRestDone(true);
        })
        .catch((e: unknown) => {
          if (!alive) return;
          const status = (e as { status?: number }).status;
          setRestError(status ? `HTTP ${status}: ${(e as Error).message}` : (e as Error).message || "Network error");
          timer = setTimeout(load, 4000);
        });
    };
    load();

    const stop = marketSocket([], (m) => {
      if (alive && m.type === "price") {
        setWsSeen(true);
        setTicks((prev) => ({ ...prev, [m.symbol]: toTick(m, prev[m.symbol]) }));
      }
    });
    return () => {
      alive = false;
      clearTimeout(timer);
      stop();
    };
  }, []);

  const hasTicks = Object.keys(ticks).length > 0;
  const status: FeedStatus = hasTicks && (restDone || wsSeen) ? "ready" : restError ? "error" : "loading";
  return { ticks, status, error: restError };
}

/** Same as useMarketFeed, only the ticks. */
export const useMarketPrices = () => useMarketFeed().ticks;

/** A market with its live numbers applied (sample values stay when the backend has none for it). */
export function withLive(m: Market, t?: LiveTick): Market {
  if (!t || !Number.isFinite(t.price)) return m;
  const ok = (v: number, fallback: number) => (Number.isFinite(v) && v > 0 ? v : fallback);
  return {
    ...m,
    live: true,
    markPrice: ok(t.mark, t.price),
    oraclePrice: ok(t.oracle, t.price),
    change24h: Number.isFinite(t.change24hPct) ? t.change24hPct : m.change24h,
    volume24h: Number.isFinite(t.volume24hUsd) ? fmtCompactUsd(t.volume24hUsd) : m.volume24h,
    openInterest: Number.isFinite(t.openInterestUsd) ? fmtCompactUsd(t.openInterestUsd) : m.openInterest,
    // Backend sends a fraction (0.0000125); the bar shows percent.
    fundingRate: Number.isFinite(t.fundingRate) ? t.fundingRate * 100 : m.fundingRate,
    nextFundingAt: t.nextFundingAt ?? undefined,
    maxLeverage: t.maxLeverage ?? m.maxLeverage,
    takerFee: t.takerFeeRate ?? m.takerFee,
    bookGroups: t.bookGroups,
    // Logo from the backend; the built-in icon (if any) stays as the last fallback
    icon: t.logoUrl ?? m.icon,
    logoFallbacks: [...(t.logoFallbacks ?? []), ...(t.logoUrl && m.icon ? [m.icon] : [])],
  };
}

/* ---------------- Order book + trades (selected market) ---------------- */

export type LiveLevel = { price: number; size: number };
export type LiveBook = { bids: LiveLevel[]; asks: LiveLevel[] };
export type LiveTrade = { price: number; size: number; side: "buy" | "sell"; time: number; tid: string };

const toLevels = (rows: [string, string][]) => rows.map(([p, s]) => ({ price: +p, size: +s }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toTrade = (t: any): LiveTrade => ({ price: +t.price, size: +t.size, side: t.side === "BUY" ? "buy" : "sell", time: t.time, tid: String(t.tid) });

/**
 * Order book (bids best first, asks best first) + recent trades (newest first) of one market.
 * `group` = price step ("" = raw levels). Book stays null when the backend has no such market.
 */
export function useBookAndTrades(symbol: string, group: string, depth = 7) {
  const [book, setBook] = useState<LiveBook | null>(null);
  const [trades, setTrades] = useState<LiveTrade[]>([]);

  useEffect(() => {
    let alive = true;
    setBook(null);
    setTrades([]);
    const path = `/terminal/markets/${encodeURIComponent(symbol)}`;
    api<{ bids: [string, string][]; asks: [string, string][] }>(`${path}/book?depth=${depth}${group ? `&group=${group}` : ""}`)
      .then((b) => alive && setBook({ bids: toLevels(b.bids), asks: toLevels(b.asks) }))
      .catch(() => {});
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    api<{ trades: any[] }>(`${path}/trades?limit=30`)
      .then((r) => alive && setTrades(r.trades.map(toTrade)))
      .catch(() => {});

    const stop = marketSocket(
      [
        // Prices come from useMarketPrices; this socket only carries the selected market's book and trades.
        { op: "unsubscribe", channels: ["price"] },
        { op: "subscribe", symbols: [symbol], channels: ["book", "trades"], depth, group },
      ],
      (m) => {
        if (!alive || m.symbol !== symbol) return;
        if (m.type === "book") setBook({ bids: toLevels(m.bids), asks: toLevels(m.asks) });
        if (m.type === "trades") {
          const fresh = (m.trades as unknown[]).map(toTrade);
          setTrades((prev) => (m.snapshot ? fresh : [...fresh, ...prev]).slice(0, 30));
        }
      },
    );
    return () => {
      alive = false;
      stop();
    };
  }, [symbol, group, depth]);

  return { book, trades };
}

/** $2.09B / $912.40M / $96.10K */
export function fmtCompactUsd(n: number) {
  const a = Math.abs(n);
  const [v, s] = a >= 1e9 ? [n / 1e9, "B"] : a >= 1e6 ? [n / 1e6, "M"] : a >= 1e3 ? [n / 1e3, "K"] : [n, ""];
  return `$${(v as number).toFixed(2)}${s}`;
}