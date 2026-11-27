import type { Candle } from "./data";

/** One plotted point: chart time (seconds) + value (+ bar colour for histograms). */
export type Point = { time: number; value: number; color?: string };

export type IndicatorLine = { color: string; type?: "line" | "histogram" };

export type IndicatorDef = {
  id: string;
  label: string;
  /** "overlay" draws on the price; "panel" gets its own strip under the price. */
  kind: "overlay" | "panel";
  lines: IndicatorLine[];
  /** Dashed reference levels in a panel (e.g. RSI 70 / 30). */
  guides?: number[];
  compute: (bars: Candle[]) => Point[][];
};

/* ---------- Helpers on values aligned with the bars (NaN = not enough bars yet) ---------- */

type Series = number[];

const closes = (b: Candle[]) => b.map((x) => x.close);

function smaOf(v: Series, n: number): Series {
  const out: Series = new Array(v.length).fill(NaN);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < v.length; i++) {
    if (!Number.isFinite(v[i])) continue;
    sum += v[i];
    count++;
    if (count > n) sum -= v[i - n];
    if (count >= n) out[i] = sum / n;
  }
  return out;
}

/** EMA seeded with the SMA of its first n valid values (the usual charting convention). */
function emaOf(v: Series, n: number): Series {
  const out: Series = new Array(v.length).fill(NaN);
  const k = 2 / (n + 1);
  let seen = 0;
  let sum = 0;
  let prev = NaN;
  for (let i = 0; i < v.length; i++) {
    if (!Number.isFinite(v[i])) continue;
    seen++;
    if (seen < n) sum += v[i];
    else if (seen === n) prev = (sum + v[i]) / n;
    else prev = v[i] * k + prev * (1 - k);
    if (seen >= n) out[i] = prev;
  }
  return out;
}

/** Wilder smoothing (RSI, ATR): seed = SMA of first n, then prev + (x - prev) / n. */
function rmaOf(v: Series, n: number): Series {
  const out: Series = new Array(v.length).fill(NaN);
  let seen = 0;
  let sum = 0;
  let prev = NaN;
  for (let i = 0; i < v.length; i++) {
    if (!Number.isFinite(v[i])) continue;
    seen++;
    if (seen < n) sum += v[i];
    else if (seen === n) prev = (sum + v[i]) / n;
    else prev = prev + (v[i] - prev) / n;
    if (seen >= n) out[i] = prev;
  }
  return out;
}

function wmaOf(v: Series, n: number): Series {
  const den = (n * (n + 1)) / 2;
  return v.map((_, i) => {
    if (i < n - 1) return NaN;
    let s = 0;
    for (let j = 0; j < n; j++) s += v[i - j] * (n - j);
    return s / den;
  });
}

const highest = (b: Candle[], n: number) => b.map((_, i) => (i < n - 1 ? NaN : Math.max(...b.slice(i - n + 1, i + 1).map((x) => x.high))));
const lowest = (b: Candle[], n: number) => b.map((_, i) => (i < n - 1 ? NaN : Math.min(...b.slice(i - n + 1, i + 1).map((x) => x.low))));
const trueRange = (b: Candle[]) => b.map((x, i) => (i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - b[i - 1].close), Math.abs(x.low - b[i - 1].close))));

/** Values -> points, skipping the warm-up bars. */
const pts = (b: Candle[], v: Series, color?: (x: number) => string): Point[] =>
  v.flatMap((x, i) => (Number.isFinite(x) ? [{ time: b[i].time, value: x, ...(color ? { color: color(x) } : {}) }] : []));

/* ---------- Indicators ---------- */

function bollinger(b: Candle[], n: number, mult: number): Point[][] {
  const c = closes(b);
  const mid = smaOf(c, n);
  const sd = c.map((_, i) => (Number.isFinite(mid[i]) ? Math.sqrt(c.slice(i - n + 1, i + 1).reduce((s, x) => s + (x - mid[i]) ** 2, 0) / n) : NaN));
  return [pts(b, mid.map((m, i) => m + mult * sd[i])), pts(b, mid), pts(b, mid.map((m, i) => m - mult * sd[i]))];
}

/** VWAP from the typical price (H+L+C)/3, restarting each UTC day on intraday charts. */
function vwap(b: Candle[]): Point[] {
  const intraday = b.length > 1 && b[1].time - b[0].time < 86_400;
  let pv = 0;
  let vol = 0;
  let day = -1;
  return b.map((x) => {
    const d = Math.floor(x.time / 86_400);
    if (intraday && d !== day) {
      pv = 0;
      vol = 0;
      day = d;
    }
    pv += ((x.high + x.low + x.close) / 3) * x.volume;
    vol += x.volume;
    return { time: x.time, value: vol ? pv / vol : x.close };
  });
}

function rsi(b: Candle[], n: number): Series {
  const c = closes(b);
  const up = c.map((x, i) => (i === 0 ? NaN : Math.max(x - c[i - 1], 0)));
  const down = c.map((x, i) => (i === 0 ? NaN : Math.max(c[i - 1] - x, 0)));
  const au = rmaOf(up, n);
  const ad = rmaOf(down, n);
  return au.map((u, i) => (ad[i] === 0 ? 100 : 100 - 100 / (1 + u / ad[i])));
}

function macd(b: Candle[]): Point[][] {
  const c = closes(b);
  const fast = emaOf(c, 12);
  const slow = emaOf(c, 26);
  const line = fast.map((f, i) => f - slow[i]);
  const signal = emaOf(line, 9);
  const hist = line.map((m, i) => m - signal[i]);
  return [pts(b, hist, (x) => (x >= 0 ? "rgba(28,183,121,0.6)" : "rgba(225,64,64,0.6)")), pts(b, line), pts(b, signal)];
}

function stochastic(b: Candle[], n: number, smooth: number): Point[][] {
  const hh = highest(b, n);
  const ll = lowest(b, n);
  const k = b.map((x, i) => (hh[i] === ll[i] ? 50 : ((x.close - ll[i]) / (hh[i] - ll[i])) * 100));
  return [pts(b, k), pts(b, smaOf(k, smooth))];
}

function keltner(b: Candle[], n: number, atrN: number, mult: number): Point[][] {
  const mid = emaOf(closes(b), n);
  const atr = rmaOf(trueRange(b), atrN);
  return [pts(b, mid.map((m, i) => m + mult * atr[i])), pts(b, mid), pts(b, mid.map((m, i) => m - mult * atr[i]))];
}

function donchian(b: Candle[], n: number): Point[][] {
  const hh = highest(b, n);
  const ll = lowest(b, n);
  return [pts(b, hh), pts(b, hh.map((h, i) => (h + ll[i]) / 2)), pts(b, ll)];
}

const GOLD = "#D4B678";
const BLUE = "#3253F5";
const PURPLE = "#B07CFF";
const CYAN = "#22D3EE";
const ORANGE = "#F59E0B";
const BAND = "rgba(255,255,255,0.45)";
const BAND_MID = "rgba(255,255,255,0.25)";

const ma = (n: number, color: string): IndicatorDef => ({ id: `ma${n}`, label: `Moving Average (${n})`, kind: "overlay", lines: [{ color }], compute: (b) => [pts(b, smaOf(closes(b), n))] });
const ema = (n: number, color: string): IndicatorDef => ({ id: `ema${n}`, label: `Exponential Moving Average (${n})`, kind: "overlay", lines: [{ color }], compute: (b) => [pts(b, emaOf(closes(b), n))] });

// Colours stay clear of the long-green / short-red candles. Sorted A–Z like the reference list.
const LIST: IndicatorDef[] = [
  { id: "atr", label: "Average True Range (14)", kind: "panel", lines: [{ color: ORANGE }], compute: (b) => [pts(b, rmaOf(trueRange(b), 14))] },
  { id: "bb", label: "Bollinger Bands (20, 2)", kind: "overlay", lines: [{ color: BAND }, { color: BAND_MID }, { color: BAND }], compute: (b) => bollinger(b, 20, 2) },
  { id: "donchian", label: "Donchian Channels (20)", kind: "overlay", lines: [{ color: CYAN }, { color: BAND_MID }, { color: CYAN }], compute: (b) => donchian(b, 20) },
  ema(9, ORANGE),
  ema(20, CYAN),
  ema(50, BLUE),
  ema(200, PURPLE),
  { id: "keltner", label: "Keltner Channels (20, 2)", kind: "overlay", lines: [{ color: PURPLE }, { color: BAND_MID }, { color: PURPLE }], compute: (b) => keltner(b, 20, 10, 2) },
  { id: "macd", label: "MACD (12, 26, 9)", kind: "panel", lines: [{ color: "", type: "histogram" }, { color: BLUE }, { color: ORANGE }], guides: [0], compute: macd },
  { id: "mom", label: "Momentum (10)", kind: "panel", lines: [{ color: CYAN }], guides: [0], compute: (b) => [pts(b, closes(b).map((c, i, a) => (i < 10 ? NaN : c - a[i - 10])))] },
  ma(20, GOLD),
  ma(50, BLUE),
  ma(200, PURPLE),
  { id: "roc", label: "Rate of Change (12)", kind: "panel", lines: [{ color: GOLD }], guides: [0], compute: (b) => [pts(b, closes(b).map((c, i, a) => (i < 12 ? NaN : ((c - a[i - 12]) / a[i - 12]) * 100)))] },
  { id: "rsi", label: "Relative Strength Index (14)", kind: "panel", lines: [{ color: PURPLE }], guides: [70, 30], compute: (b) => [pts(b, rsi(b, 14))] },
  { id: "stoch", label: "Stochastic (14, 3)", kind: "panel", lines: [{ color: BLUE }, { color: ORANGE }], guides: [80, 20], compute: (b) => stochastic(b, 14, 3) },
  { id: "vwap", label: "VWAP", kind: "overlay", lines: [{ color: CYAN }], compute: (b) => [vwap(b)] },
  { id: "wma20", label: "Weighted Moving Average (20)", kind: "overlay", lines: [{ color: ORANGE }], compute: (b) => [pts(b, wmaOf(closes(b), 20))] },
  {
    id: "willr",
    label: "Williams %R (14)",
    kind: "panel",
    lines: [{ color: CYAN }],
    guides: [-20, -80],
    compute: (b) => {
      const hh = highest(b, 14);
      const ll = lowest(b, 14);
      return [pts(b, b.map((x, i) => (hh[i] === ll[i] ? -50 : ((hh[i] - x.close) / (hh[i] - ll[i])) * -100)))];
    },
  },
];

// Natural order so "(9)" comes before "(20)" and "(200)".
export const INDICATORS = LIST.sort((a, z) => a.label.localeCompare(z.label, "en", { numeric: true }));
