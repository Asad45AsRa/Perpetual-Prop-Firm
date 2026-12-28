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
  /** The challenge of this account was passed (shown as history under Inactive) */
  challengePassed?: boolean;
  breached: boolean;
  balance: number;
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
  /** False when the stage has no profit target (Instant / funded): the target indicators are hidden. */
  profitTargetEnabled?: boolean;
};

// Figma shows #PE-1 breached at Max DD; #PE-2 is a healthy account so the order form can be tried.
const STATE: Record<string, Omit<TerminalAccount, "id" | "name" | "details" | "active">> = {
  "PE-1": {
    breached: true,
    balance: 4746.44,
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
    balance: 50312.4,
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
  /** Logo URL sent by the backend (the same logo the admin Market Management page shows). Falls back to a lettered badge. */
  icon?: string;
  /** Extra logo URLs tried in order when `icon` fails to load. */
  logoFallbacks?: string[];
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
  fundingCountdown: "--:--",
  takerFee: 0.00045,
  ...m,
});

// Static extras per symbol (icon, label). Prices and limits always come from the backend feed; the market LIST comes from the backend.
export const MARKETS: Market[] = [
  perp({ symbol: "BTC", category: "Crypto", icon: `${TERMINAL_ASSETS}/btc.svg`, maxLeverage: 1, markPrice: 0, change24h: 0, volume24h: "—", openInterest: "—", fundingRate: 0 }),
  perp({ symbol: "ETH", category: "Crypto", maxLeverage: 1, markPrice: 0, change24h: 0, volume24h: "—", openInterest: "—", fundingRate: 0 }),
];

/* ---------- Market logos ---------- */

// Logos by symbol, filled from the backend market list. Lets small components (positions table, chart header)
// show the right logo with only a symbol. The backend decides the logo (admin custom logo, Hyperliquid icon, fallbacks).
const logoRegistry = new Map<string, { icon?: string; fallbacks: string[] }>();
export const setMarketLogo = (symbol: string, icon: string | undefined, fallbacks: string[] = []) => void logoRegistry.set(symbol, { icon, fallbacks });
export const getMarketLogo = (symbol: string) => logoRegistry.get(symbol);

/** Backend MarketType -> terminal category tab. */
const CATEGORY: Record<string, MarketCategory> = { CRYPTO: "Crypto", COMMODITY: "Commodities", FX: "FX", EQUITY: "Stocks", INDEX: "Indices" };

/** Base entry for a backend symbol: our fallback row if we have one, otherwise an empty one the live feed fills in. */
export const baseMarket = (symbol: string, marketType?: string): Market =>
  MARKETS.find((m) => m.symbol === symbol) ??
  perp({ symbol, category: CATEGORY[marketType ?? ""] ?? "Crypto", maxLeverage: 1, markPrice: 0, change24h: 0, volume24h: "—", openInterest: "—", fundingRate: 0 });

/** Default market; also the market of the mock fills / orders / funding rows. */
export const market = MARKETS[0];

/** Price with decimals that suit its size (1.0842, 142.80, 59,053). */
export const fmtPrice = (n: number) => fmtNum(n, n < 10 ? 4 : n < 1000 ? 2 : n % 1 ? 1 : 0);

// Figma "Leverage Options" presets.
export const LEVERAGE_OPTIONS = [1, 2, 5, 10] as const;
export const CHART_INTERVALS = ["5m", "15m", "1h", "D", "W"] as const;
export type ChartInterval = (typeof CHART_INTERVALS)[number];

/* ---------- Candles ---------- */
// Candles, order book and trades all come from the backend (see marketData.ts); no sample data lives here.

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

/* ---------- Bottom tables ---------- */

export const POSITION_TABS = ["Positions", "Open orders", "Trade history", "Order history", "Funding history"] as const;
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

/** Short display name for tight spots: "XYZ:GOOGL" -> "GOOGL" (the dex prefix is dropped). The full symbol stays in the market bar and API calls. */
export const shortSym = (symbol: string) => symbol.slice(symbol.lastIndexOf(":") + 1);