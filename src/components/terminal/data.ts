/**
 * Terminal mock data (Figma "Terminal Design").
 * TODO(backend): replace with the trading API (markets, order book stream, positions, orders, fills, funding).
 */
import { subAccounts } from "@/components/trader-dashboard/data";

export const TERMINAL_ASSETS = "/images/terminal";

/** Hex values for places Tailwind classes can't reach (chart canvas, SVG strokes). Same as tailwind `trade.*`. */
export const TRADE_COLORS = { long: "#1CB779", short: "#E14040", blue: "#3253F5" } as const;

/* ---------- Accounts ---------- */

export type TerminalAccount = {
  id: string;
  name: string;
  details: string;
  active: boolean;
  breached: boolean;
  oraclePrice: number;
  equity: number;
  availableMargin: number;
  netRealizedPnl: number;
  /** Ring gauges in the account bar, 0–100. */
  dailyLoss: number;
  maxDd: number;
  profitTarget: number;
  /** Account health bars. */
  dailyLossUsed: number;
  dailyLossLimit: number;
  maxDdUsed: number;
  maxDdLimit: number;
  profitMade: number;
  profitGoal: number;
};

// Figma shows #PE-1 breached at Max DD; #PE-2 is a healthy account so the order form can be tried.
const STATE: Record<string, Omit<TerminalAccount, "id" | "name" | "details" | "active">> = {
  "PE-1": {
    breached: true,
    oraclePrice: 4746.44,
    equity: 4746.44,
    availableMargin: 4746.44,
    netRealizedPnl: -253.56,
    dailyLoss: 0,
    maxDd: 100,
    profitTarget: 28,
    dailyLossUsed: 0, // matches the 0% Daily Loss ring
    dailyLossLimit: 3000,
    maxDdUsed: 3216.19,
    maxDdLimit: 3000,
    profitMade: 0,
    profitGoal: 100000,
  },
  "PE-2": {
    breached: false,
    oraclePrice: 50312.4,
    equity: 50312.4,
    availableMargin: 48120.0,
    netRealizedPnl: 312.4,
    dailyLoss: 12,
    maxDd: 6,
    profitTarget: 28,
    dailyLossUsed: 300,
    dailyLossLimit: 2500,
    maxDdUsed: 300,
    maxDdLimit: 5000,
    profitMade: 1120,
    profitGoal: 4000,
  },
};

const FALLBACK = STATE["PE-1"];

export const terminalAccounts: TerminalAccount[] = subAccounts.map((a) => ({
  id: a.id,
  name: a.name,
  details: a.details,
  active: a.active,
  ...(STATE[a.id] ?? { ...FALLBACK, breached: a.status === "Breached" }),
}));

export const DEFAULT_ACCOUNT_ID = "PE-1";

/* ---------- Market ---------- */

export type MarketCategory = "Crypto" | "Commodities" | "FX" | "Stocks" | "Indices";
export const MARKET_CATEGORIES = ["All", "Crypto", "Commodities", "FX", "Stocks", "Indices"] as const;

export type Market = {
  symbol: string;
  name: string;
  category: MarketCategory;
  /** Only BTC has a Figma icon; the rest show a lettered badge. */
  icon?: string;
  maxLeverage: number;
  markPrice: number;
  oraclePrice: number;
  change24h: number;
  volume24h: string;
  openInterest: string;
  fundingRate: number;
  fundingCountdown: string;
  takerFee: number;
  /** Set when the numbers come from the backend feed (see marketData.withLive). */
  live?: boolean;
  /** Epoch ms of the next funding; the bar counts down to it. */
  nextFundingAt?: number;
  /** Price steps the backend can group the book by, e.g. ["1","2","5","10"]. */
  bookGroups?: string[];
};

const perp = (m: Omit<Market, "name" | "oraclePrice" | "fundingCountdown" | "takerFee">): Market => ({
  name: "Perpetual USD",
  oraclePrice: m.markPrice,
  fundingCountdown: "31:17",
  takerFee: 0.00045,
  ...m,
});

export const MARKETS: Market[] = [
  perp({ symbol: "BTC", category: "Crypto", icon: `${TERMINAL_ASSETS}/btc.svg`, maxLeverage: 10, markPrice: 59053, change24h: 4.1, volume24h: "$3.07B", openInterest: "$2.08B", fundingRate: -0.0002 }),
  perp({ symbol: "ETH", category: "Crypto", maxLeverage: 10, markPrice: 3120.45, change24h: 2.36, volume24h: "$1.42B", openInterest: "$912M", fundingRate: 0.0011 }),
  perp({ symbol: "SOL", category: "Crypto", maxLeverage: 5, markPrice: 142.8, change24h: -1.82, volume24h: "$388M", openInterest: "$204M", fundingRate: 0.0008 }),
  perp({ symbol: "XAU", category: "Commodities", maxLeverage: 10, markPrice: 2385.2, change24h: 0.42, volume24h: "$96M", openInterest: "$61M", fundingRate: 0.0003 }),
  perp({ symbol: "WTI", category: "Commodities", maxLeverage: 5, markPrice: 78.41, change24h: -0.93, volume24h: "$41M", openInterest: "$22M", fundingRate: 0.0002 }),
  perp({ symbol: "EURUSD", category: "FX", maxLeverage: 10, markPrice: 1.0842, change24h: 0.12, volume24h: "$57M", openInterest: "$30M", fundingRate: 0.0001 }),
  perp({ symbol: "AAPL", category: "Stocks", maxLeverage: 5, markPrice: 228.15, change24h: 1.05, volume24h: "$28M", openInterest: "$14M", fundingRate: 0.0004 }),
  perp({ symbol: "NVDA", category: "Stocks", maxLeverage: 5, markPrice: 131.62, change24h: -2.4, volume24h: "$33M", openInterest: "$19M", fundingRate: 0.0005 }),
  perp({ symbol: "SPX", category: "Indices", maxLeverage: 10, markPrice: 5610.4, change24h: 0.64, volume24h: "$74M", openInterest: "$48M", fundingRate: 0.0002 }),
];

/** Default market; also the market of the mock fills / orders / funding rows. */
export const market = MARKETS[0];

/** Mock book, candles and trades are drawn around BTC; other markets reuse them scaled to their price. */
export const priceScale = (m: Market) => m.markPrice / market.markPrice;

/** Price with decimals that suit its size (1.0842, 142.80, 59,053). */
export const fmtPrice = (n: number) => fmtNum(n, n < 10 ? 4 : n < 1000 ? 2 : n % 1 ? 1 : 0);

// Figma "Leverage Options" presets.
export const LEVERAGE_OPTIONS = [1, 2, 5, 10] as const;
export const CHART_INTERVALS = ["5m", "15m", "1h", "D", "W"] as const;
export type ChartInterval = (typeof CHART_INTERVALS)[number];

/* ---------- Candles (deterministic so server and client render the same) ---------- */

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const INTERVAL_SECONDS: Record<ChartInterval, number> = { "5m": 300, "15m": 900, "1h": 3600, D: 86400, W: 604800 };

export function makeCandles(interval: ChartInterval, count = 160): Candle[] {
  const rand = seeded(interval.length * 7919 + count);
  const step = INTERVAL_SECONDS[interval];
  const end = Math.floor(Date.UTC(2026, 10, 26, 12) / 1000);
  let price = 57800;
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const drift = (rand() - 0.47) * 260;
    const open = price;
    const close = Math.max(1000, open + drift);
    const high = Math.max(open, close) + rand() * 140;
    const low = Math.min(open, close) - rand() * 140;
    out.push({ time: end - (count - i) * step, open, high, low, close, volume: 40 + rand() * 160 });
    price = close;
  }
  return out;
}

/* ---------- Order book & trades ---------- */

export type BookLevel = { price: number; size: number; total: number };

function levels(start: number, dir: 1 | -1, rand: () => number): BookLevel[] {
  let total = 0;
  return Array.from({ length: 7 }, (_, i) => {
    const size = +(5 + rand() * 15).toFixed(3);
    total += size;
    return { price: start + dir * i * 23.5, size, total: +total.toFixed(3) };
  });
}

const bookRand = seeded(42);
/** Asks are listed highest first (top of the book is closest to the spread). */
export const asks = levels(58950, 1, bookRand).reverse();
export const bids = levels(58901, -1, bookRand);
export const midPrice = 58925.5;
export const spreadPct = 0.002;
export const BOOK_GROUPS = ["Exact", "1", "10", "100"] as const;

export type RecentTrade = { price: number; size: number; time: string; side: "buy" | "sell" };
const tradeRand = seeded(7);
export const recentTrades: RecentTrade[] = Array.from({ length: 23 }, (_, i) => ({
  price: 58925 + Math.round((tradeRand() - 0.5) * 60),
  size: +(tradeRand() * 0.3).toFixed(4),
  time: `12:23:${String(59 - i * 2).padStart(2, "0")}`,
  side: tradeRand() > 0.45 ? "buy" : "sell",
}));

/* ---------- Bottom tables ---------- */

export const POSITION_TABS = ["Active position", "Open orders", "Trade history", "Order history", "Funding history"] as const;
export type PositionTab = (typeof POSITION_TABS)[number];

export type Side = "Long" | "Short" | "Buy" | "Sell";
export const isLongSide = (s: Side) => s === "Long" || s === "Buy";

export type TradeFill = {
  id: string;
  side: Side;
  size: number;
  time: string;
  execution: string;
  fillPrice: number;
  value: number;
  fee: number;
  pnl: number;
};

export const tradeHistory: TradeFill[] = [
  { id: "f1", side: "Sell", size: 0.76555, time: "2026-11-06 15:05", execution: "Daily Loss Limit", fillPrice: 64542, value: 49410.13, fee: 22.2346, pnl: -228.11 },
  ...Array.from({ length: 5 }, (_, i) => ({
    id: `f${i + 2}`,
    side: "Long" as const,
    size: 0.76555,
    time: "2026-11-06 15:05",
    execution: "Limit",
    fillPrice: 64542,
    value: 49410.13,
    fee: 22.2346,
    pnl: -228.11,
  })),
  { id: "f7", side: "Long", size: 0.76555, time: "2026-11-06 15:05", execution: "Market", fillPrice: 64542, value: 49410.13, fee: 22.2346, pnl: -228.11 },
];

export type OrderRow = {
  id: string;
  side: Side;
  size: number;
  time: string;
  type: string;
  price: number;
  trigger: number | null;
  reduceOnly: boolean;
  status: "Filled" | "Rejected" | "Cancelled" | "Open";
};

export const orderHistory: OrderRow[] = [
  { id: "o1", side: "Sell", size: 0.76555, time: "2026-11-06 15:05", type: "Market", price: 64542, trigger: 49410.13, reduceOnly: false, status: "Filled" },
  { id: "o2", side: "Buy", size: 0.76555, time: "2026-11-06 15:05", type: "Market", price: 64542, trigger: 49410.13, reduceOnly: false, status: "Rejected" },
  ...Array.from({ length: 5 }, (_, i) => ({
    id: `o${i + 3}`,
    side: "Sell" as const,
    size: 0.76555,
    time: "2026-11-06 15:05",
    type: "Market",
    price: 64542,
    trigger: 49410.13,
    reduceOnly: false,
    status: "Filled" as const,
  })),
];

// Figma "Terminal Open Orders" shows the empty state.
export const openOrders: OrderRow[] = [];
export type FundingRow = { id: string; side: Side; size: number; time: string; rate: number; payment: number };
export const fundingHistory: FundingRow[] = Array.from({ length: 5 }, (_, i) => ({
  id: `fu${i + 1}`,
  side: "Long" as const,
  size: 0.76555,
  time: "2026-11-06 15:05",
  rate: 0.0013,
  payment: -0.6213,
}));

/* ---------- Formatting ---------- */

export const fmtUsd = (n: number, digits = 2) =>
  `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
export const fmtNum = (n: number, digits = 2) => n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
