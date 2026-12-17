import type { IChartApi, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time, UTCTimestamp } from "lightweight-charts";
import { TRADE_COLORS } from "./data";

/** One execution: fill price and fill time (seconds), B = buy, S = sell. */
export type TradeMark = { id: string; time: number; price: number; side: "BUY" | "SELL" };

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
 * Green "B" / red "S" circles at the exact fill price on the candle of the fill. Drawn as a series primitive because the
 * built-in markers cannot put the letter inside the circle.
 */
export class TradeMarkersPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private marks: { bar: number; price: number; side: "BUY" | "SELL" }[] = [];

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
      return bar == null ? [] : [{ bar, price: m.price, side: m.side }];
    });
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        const { chart, series } = this;
        if (!chart || !series) return;
        target.useMediaCoordinateSpace(({ context: ctx }) => {
          ctx.font = "bold 9px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          for (const m of this.marks) {
            const x = chart.timeScale().timeToCoordinate(m.bar as UTCTimestamp);
            const y = series.priceToCoordinate(m.price);
            if (x == null || y == null) continue;
            ctx.beginPath();
            ctx.arc(x, y, RADIUS, 0, Math.PI * 2);
            ctx.fillStyle = m.side === "BUY" ? TRADE_COLORS.long : TRADE_COLORS.short;
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = "rgba(0,0,0,0.35)";
            ctx.stroke();
            ctx.fillStyle = "#fff";
            ctx.fillText(m.side === "BUY" ? "B" : "S", x, y + 0.5);
          }
        });
      },
    };
    return [{ renderer: () => renderer, zOrder: () => "top" }];
  }
}
