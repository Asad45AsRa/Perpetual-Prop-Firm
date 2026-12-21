import type { IChartApi, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time, UTCTimestamp } from "lightweight-charts";
import { fmtPrice } from "./data";

/** A chart point in data space: time (unix seconds, may lie between or after bars) and price. */
export type DrawPoint = { time: number; price: number };
export type DrawTool = "cursor" | "trend" | "ray" | "hline" | "fib" | "pattern" | "position" | "measure" | "brush" | "text" | "emoji";
export type Drawing =
  | { id: string; type: "trend" | "ray" | "measure" | "fib"; a: DrawPoint; b: DrawPoint }
  | { id: string; type: "hline"; a: DrawPoint }
  | { id: string; type: "text" | "emoji"; a: DrawPoint; text: string }
  /** Long / short position: entry, target, stop (stop is missing while the third point is still being placed). */
  | { id: string; type: "position"; a: DrawPoint; b: DrawPoint; c?: DrawPoint }
  /** XABCD pattern (up to 5 points) and freehand brush strokes. */
  | { id: string; type: "pattern" | "brush"; pts: DrawPoint[] };

/** Clicks a tool needs. Brush is a press-and-drag stroke (0). */
export const CLICKS: Record<Exclude<DrawTool, "cursor">, number> = { trend: 2, ray: 2, measure: 2, fib: 2, hline: 1, text: 1, emoji: 1, position: 3, pattern: 5, brush: 0 };

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_COLORS = ["#9e9e9e", "#E14040", "#F0A020", "#1CB779", "#3BA7D8", "#3253F5", "#9e9e9e"];
const PATTERN_LABELS = ["X", "A", "B", "C", "D"];

const GOLD = "#C9A55A";

/**
 * Time <-> fractional bar index over the loaded bars. Times between bars interpolate, times after the last bar extend
 * at the bar interval, so a drawing keeps its place on every interval and in the empty space right of the last candle.
 */
export function timeToIndex(t: number, bars: number[]): number | null {
  const n = bars.length;
  if (n === 0) return null;
  const step = n > 1 ? bars[n - 1] - bars[n - 2] : 60;
  if (t >= bars[n - 1]) return n - 1 + (t - bars[n - 1]) / step;
  if (t <= bars[0]) return (t - bars[0]) / step;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (bars[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - bars[lo]) / (bars[hi] - bars[lo]);
}

export function indexToTime(i: number, bars: number[]): number | null {
  const n = bars.length;
  if (n === 0) return null;
  const step = n > 1 ? bars[n - 1] - bars[n - 2] : 60;
  if (i >= n - 1) return bars[n - 1] + (i - (n - 1)) * step;
  if (i <= 0) return bars[0] + i * step;
  const lo = Math.floor(i);
  return bars[lo] + (i - lo) * (bars[lo + 1] - bars[lo]);
}

/** Draws the saved drawings plus the one being placed; positions are recomputed on every frame (zoom, pan, new bars). */
export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private items: Drawing[] = [];
  private draft: Drawing | null = null;

  constructor(private bars: () => number[]) {}

  attached({ chart, series, requestUpdate }: SeriesAttachedParameter<Time>) {
    this.chart = chart;
    this.series = series;
    this.requestUpdate = requestUpdate;
  }

  detached() {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  set(items: Drawing[], draft: Drawing | null) {
    this.items = items;
    this.draft = draft;
    this.requestUpdate?.();
  }

  /** Data point under a pane pixel, or null outside the data. */
  pointAt(x: number, y: number): DrawPoint | null {
    const { chart, series } = this;
    if (!chart || !series) return null;
    const logical = chart.timeScale().coordinateToLogical(x);
    const price = series.coordinateToPrice(y);
    const time = logical == null ? null : indexToTime(logical, this.bars());
    return time == null || price == null ? null : { time, price: Number(price) };
  }

  private xy(p: DrawPoint): { x: number; y: number } | null {
    const { chart, series } = this;
    if (!chart || !series) return null;
    const x = this.timeToX(p.time);
    const y = series.priceToCoordinate(p.price);
    return x == null || y == null ? null : { x, y };
  }

  /** Pixel x of a time: between the two neighbouring bars' own positions, or past the last bar at the bar spacing. */
  private timeToX(t: number): number | null {
    const ts = this.chart?.timeScale();
    const bars = this.bars();
    const i = timeToIndex(t, bars);
    if (!ts || i == null) return null;
    const n = bars.length;
    const lo = Math.max(0, Math.min(n - 1, Math.floor(i)));
    const xLo = ts.timeToCoordinate(bars[lo] as UTCTimestamp);
    if (xLo == null) return null;
    if (i >= n - 1 || i < 0 || lo === n - 1) return xLo + (i - lo) * ts.options().barSpacing;
    const xHi = ts.timeToCoordinate(bars[lo + 1] as UTCTimestamp);
    return xHi == null ? null : xLo + (i - lo) * (xHi - xLo);
  }

  paneViews(): readonly IPrimitivePaneView[] {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
          const list = this.draft ? [...this.items, this.draft] : this.items;
          for (const d of list) {
            ctx.save();
            if (d === this.draft) ctx.globalAlpha = 0.75;
            this.drawOne(ctx, d, mediaSize.width);
            ctx.restore();
          }
        });
      },
    };
    return [{ renderer: () => renderer, zOrder: () => "top" }];
  }

  private drawOne(ctx: CanvasRenderingContext2D, d: Drawing, width: number) {
    if ("pts" in d) return this.drawPath(ctx, d.type, d.pts);
    const a = this.xy(d.a);
    if (!a) return;
    ctx.strokeStyle = GOLD;
    ctx.fillStyle = GOLD;
    ctx.lineWidth = 1.5;
    ctx.font = "11px sans-serif";
    if (d.type === "hline") {
      ctx.beginPath();
      ctx.moveTo(0, a.y);
      ctx.lineTo(width, a.y);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(fmtPrice(d.a.price), width - 6, a.y - 3);
      return;
    }
    if ("text" in d) {
      ctx.textAlign = d.type === "emoji" ? "center" : "left";
      ctx.textBaseline = "middle";
      ctx.font = d.type === "emoji" ? "22px sans-serif" : "12px sans-serif";
      ctx.fillStyle = "#fff";
      ctx.fillText(d.text, a.x, a.y);
      return;
    }
    if (!("b" in d)) return;
    const b = this.xy(d.b);
    if (!b) return;
    if (d.type === "fib") {
      // Retracement levels between the two prices, from the first point to the right edge
      const x0 = Math.min(a.x, b.x);
      ctx.lineWidth = 1;
      ctx.font = "10px sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      FIB_LEVELS.forEach((lv, i) => {
        const price = d.b.price + (d.a.price - d.b.price) * lv;
        const y = this.series?.priceToCoordinate(price);
        if (y == null) return;
        ctx.strokeStyle = FIB_COLORS[i];
        ctx.fillStyle = FIB_COLORS[i];
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
        ctx.fillText(`${lv} (${fmtPrice(price)})`, x0 + 4, y - 2);
      });
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      return;
    }
    if (d.type === "position") return this.drawPosition(ctx, d, a, b);
    if (d.type === "measure") {
      const up = d.b.price >= d.a.price;
      ctx.fillStyle = up ? "rgba(28,183,121,0.15)" : "rgba(225,64,64,0.15)";
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.strokeStyle = up ? "rgba(28,183,121,0.8)" : "rgba(225,64,64,0.8)";
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      const bars = this.bars();
      const ia = timeToIndex(d.a.time, bars) ?? 0;
      const ib = timeToIndex(d.b.time, bars) ?? 0;
      const diff = d.b.price - d.a.price;
      const label = `${diff >= 0 ? "+" : "−"}${fmtPrice(Math.abs(diff))} (${diff >= 0 ? "+" : "−"}${Math.abs((diff / d.a.price) * 100).toFixed(2)}%) · ${Math.round(Math.abs(ib - ia))} bars`;
      ctx.font = "11px sans-serif";
      const w = ctx.measureText(label).width + 12;
      const lx = (a.x + b.x) / 2 - w / 2;
      const ly = up ? Math.min(a.y, b.y) - 22 : Math.max(a.y, b.y) + 4;
      ctx.fillStyle = up ? "rgba(28,183,121,0.9)" : "rgba(225,64,64,0.9)";
      ctx.fillRect(lx, ly, w, 18);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, lx + w / 2, ly + 9);
      return;
    }
    let end = b;
    if (d.type === "ray" && b.x !== a.x) {
      // Extend from A through B to the pane edge
      const edge = b.x > a.x ? width : 0;
      end = { x: edge, y: a.y + ((b.y - a.y) * (edge - a.x)) / (b.x - a.x) };
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    for (const p of d.type === "ray" ? [a] : [a, b]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** XABCD pattern (labelled legs, XAB and BCD triangles) or a freehand brush stroke. */
  private drawPath(ctx: CanvasRenderingContext2D, type: "pattern" | "brush", pts: DrawPoint[]) {
    const xy = pts.map((p) => this.xy(p)).filter((p): p is { x: number; y: number } => !!p);
    if (xy.length < 2) return;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = type === "brush" ? 2 : 1.5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (type === "pattern") {
      ctx.fillStyle = "rgba(201,165,90,0.12)";
      for (const [i, j, k] of [[0, 1, 2], [2, 3, 4]]) {
        if (!xy[k]) continue;
        ctx.beginPath();
        ctx.moveTo(xy[i].x, xy[i].y);
        ctx.lineTo(xy[j].x, xy[j].y);
        ctx.lineTo(xy[k].x, xy[k].y);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.beginPath();
    ctx.moveTo(xy[0].x, xy[0].y);
    for (const p of xy.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (type === "pattern") {
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      xy.forEach((p, i) => {
        ctx.fillStyle = GOLD;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#16140f";
        ctx.fillText(PATTERN_LABELS[i] ?? "", p.x, p.y + 0.5);
      });
    }
  }

  /** Long / short position: green box entry to target, red box entry to stop, with distances and the reward : risk. */
  private drawPosition(ctx: CanvasRenderingContext2D, d: Extract<Drawing, { type: "position" }>, a: { x: number; y: number }, b: { x: number; y: number }) {
    const c = d.c ? this.xy(d.c) : null;
    const right = Math.max(a.x + 140, b.x, c?.x ?? 0);
    const w = right - a.x;
    const entry = d.a.price;
    const pct = (p: number) => `${p >= entry ? "+" : "−"}${fmtPrice(Math.abs(p - entry))} (${Math.abs(((p - entry) / entry) * 100).toFixed(2)}%)`;
    const box = (y: number, fill: string, label: string) => {
      ctx.fillStyle = fill;
      ctx.fillRect(a.x, Math.min(a.y, y), w, Math.abs(y - a.y));
      ctx.fillStyle = "#fff";
      ctx.font = "11px sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = y < a.y ? "bottom" : "top";
      ctx.fillText(label, a.x + 6, y < a.y ? y - 3 : y + 3);
    };
    box(b.y, "rgba(28,183,121,0.22)", `Target ${pct(d.b.price)}`);
    if (c && d.c) {
      box(c.y, "rgba(225,64,64,0.22)", `Stop ${pct(d.c.price)}`);
      const risk = Math.abs(d.c.price - entry);
      const rr = risk > 0 ? Math.abs(d.b.price - entry) / risk : 0;
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      ctx.fillText(`${d.b.price >= entry ? "Long" : "Short"} · R:R ${rr.toFixed(2)}`, a.x + 6, a.y);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(right, a.y);
    ctx.stroke();
  }
}

const key = (symbol: string) => `perpeye.drawings.${symbol}`;

/** Drawings of a market, saved in this browser. */
export function loadDrawings(symbol: string): Drawing[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(symbol)) ?? "[]");
    return Array.isArray(v) ? (v as Drawing[]) : [];
  } catch {
    return [];
  }
}

export function saveDrawings(symbol: string, items: Drawing[]) {
  try {
    if (items.length) localStorage.setItem(key(symbol), JSON.stringify(items));
    else localStorage.removeItem(key(symbol));
  } catch {
    // storage full / blocked: drawings stay for this session only
  }
}
