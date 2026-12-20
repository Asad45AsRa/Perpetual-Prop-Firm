import type { IChartApi, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time, UTCTimestamp } from "lightweight-charts";
import { TRADE_COLORS } from "./data";

/** One execution: fill id, fill time (seconds, UTC), fill price, executed side, quantity and fee. */
export type TradeMark = { id: string; time: number; price: number; side: "BUY" | "SELL"; size: number; fee: number | null };

/** A drawn marker: one fill, or several fills of the same side on the same candle that would overlap on screen. */
export type MarkCluster = { x: number; y: number; side: "BUY" | "SELL"; fills: TradeMark[] };

/**
 * Candle a fill belongs to: the last bar that starts at or before the fill (works for every interval, D and W included).
 * Fills before the first loaded candle are not on screen, so they get no marker; fills after the last bar sit on the forming bar.
 */
export function barTimeOf(fillTime: number, barTimes: number[]): number | null {
  if (barTimes.length === 0 || fillTime < barTimes[0]) return null;
  let lo = 0;
  let hi = barTimes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (barTimes[mid] <= fillTime) lo = mid;
    else hi = mid - 1;
  }
  return barTimes[lo];
}

const RADIUS = 7;

/**
 * Groups placed fills into clusters: same candle (same x), same side, and circles closer than one diameter (y).
 * The cluster sits at the first fill's position, so a single fill is always anchored at its exact price.
 */
export function clusterMarks(placed: { x: number; y: number; mark: TradeMark }[], gap = RADIUS * 2): MarkCluster[] {
  const sorted = placed.slice().sort((a, b) => a.x - b.x || (a.mark.side < b.mark.side ? -1 : a.mark.side > b.mark.side ? 1 : 0) || a.y - b.y);
  const out: MarkCluster[] = [];
  let prevY = 0; // y of the previous fill, so a chain of close fills merges into one cluster
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.side === p.mark.side && Math.abs(p.y - prevY) < gap) last.fills.push(p.mark);
    else out.push({ x: p.x, y: p.y, side: p.mark.side, fills: [p.mark] });
    prevY = p.y;
  }
  // A buy and a sell cluster on the same candle at (nearly) the same price would hide each other: B moves just below the
  // fill price and S just above, each still touching its anchor.
  for (const b of out) {
    if (b.side !== "BUY") continue;
    const s = out.find((o) => o.side === "SELL" && o.x === b.x && Math.abs(o.y - b.y) < gap);
    if (!s) continue;
    const mid = (b.y + s.y) / 2;
    b.y = Math.max(b.y, mid + gap / 2);
    s.y = Math.min(s.y, mid - gap / 2);
  }
  return out;
}

/**
 * Green "B" / red "S" circles at the exact fill price on the candle of the fill. Drawn as a series primitive because the
 * built-in markers cannot put the letter inside the circle. Overlapping fills merge into one circle with a count.
 */
export class TradeMarkersPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private marks: { bar: number; mark: TradeMark }[] = [];
  /** Clusters as last drawn (media pixels), for hover / tap hit tests. */
  private drawn: MarkCluster[] = [];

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

  setMarks(marks: TradeMark[], barTimes: number[]) {
    this.marks = marks.flatMap((m) => {
      const bar = barTimeOf(m.time, barTimes);
      return bar == null ? [] : [{ bar, mark: m }];
    });
    this.requestUpdate?.();
  }

  /** The marker under a chart point (pane pixels), or null. */
  clusterAt(x: number, y: number): MarkCluster | null {
    for (let i = this.drawn.length - 1; i >= 0; i--) {
      const c = this.drawn[i];
      if ((c.x - x) ** 2 + (c.y - y) ** 2 <= (RADIUS + 3) ** 2) return c;
    }
    return null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        const { chart, series } = this;
        if (!chart || !series) return;
        const placed = this.marks.flatMap(({ bar, mark }) => {
          const x = chart.timeScale().timeToCoordinate(bar as UTCTimestamp);
          const y = series.priceToCoordinate(mark.price);
          return x == null || y == null ? [] : [{ x, y, mark }];
        });
        this.drawn = clusterMarks(placed);
        target.useMediaCoordinateSpace(({ context: ctx }) => {
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          for (const c of this.drawn) {
            ctx.beginPath();
            ctx.arc(c.x, c.y, RADIUS, 0, Math.PI * 2);
            ctx.fillStyle = c.side === "BUY" ? TRADE_COLORS.long : TRADE_COLORS.short;
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = "rgba(0,0,0,0.35)";
            ctx.stroke();
            ctx.font = "bold 9px sans-serif";
            ctx.fillStyle = "#fff";
            ctx.fillText(c.side === "BUY" ? "B" : "S", c.x, c.y + 0.5);
            if (c.fills.length > 1) {
              // Count badge on the top right: several fills share this circle (details on hover / tap)
              const bx = c.x + RADIUS;
              const by = c.y - RADIUS;
              ctx.beginPath();
              ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
              ctx.fillStyle = "#16140f";
              ctx.fill();
              ctx.font = "bold 8px sans-serif";
              ctx.fillStyle = "#fff";
              ctx.fillText(c.fills.length > 9 ? "9+" : String(c.fills.length), bx, by + 0.5);
            }
          }
        });
      },
    };
    return [{ renderer: () => renderer, zOrder: () => "top" }];
  }
}
