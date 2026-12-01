"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Keyboard, Maximize, Menu, Minimize, Minus, Plus, RotateCw, Sigma } from "lucide-react";
import type { IChartApi, ISeriesApi, SeriesType, UTCTimestamp } from "lightweight-charts";
import { cn } from "@/lib/utils";
import { CHART_INTERVALS, TRADE_COLORS, fmtNum, fmtPrice, type Candle, type ChartInterval, type Market } from "./data";
import { INDICATORS, type Point } from "./indicators";
import { IndicatorsDialog, type IndicatorScope } from "./IndicatorsDialog";
import { useBookAndTrades, useCandles, useLiveCandle } from "./marketData";
import { Checkbox, MarketIcon } from "./ui";

const toData = (pts: Point[]) => pts.map((q) => ({ time: q.time as UTCTimestamp, value: q.value, ...(q.color ? { color: q.color } : {}) }));
const NO_INDICATORS = new Set<string>();
type ChartLib = typeof import("lightweight-charts");

const VIEWS = ["Price Chart", "Depth"] as const;
type View = (typeof VIEWS)[number];

/** Cumulative order-book depth from the backend book: bids (green) left of the mid price, asks (red) right. */
function DepthChart({ symbol }: { symbol: string }) {
  const { book } = useBookAndTrades(symbol, "", 20);
  if (!book || book.bids.length === 0 || book.asks.length === 0) {
    return <div className="flex h-full items-center justify-center text-[12px] text-white/40">Loading depth from the backend…</div>;
  }
  const cum = (rows: { price: number; size: number }[]) => {
    let total = 0;
    return rows.map((l) => ({ price: l.price, total: (total += l.size) }));
  };
  const bidPts = cum(book.bids).reverse(); // lowest -> highest price
  const askPts = cum(book.asks); // lowest -> highest price
  const lo = bidPts[0].price;
  const hi = askPts[askPts.length - 1].price;
  const maxTotal = Math.max(bidPts[0].total, askPts[askPts.length - 1].total) || 1;
  const span = hi - lo || 1;
  const x = (p: number) => ((p - lo) / span) * 100;
  const y = (t: number) => 100 - (t / maxTotal) * 92;
  const area = (pts: { price: number; total: number }[]) =>
    `M${x(pts[0].price)},100 ` + pts.map((p) => `L${x(p.price)},${y(p.total)}`).join(" ") + ` L${x(pts[pts.length - 1].price)},100 Z`;

  return (
    <div className="relative h-full w-full px-[12px] pb-[24px] pt-[8px]">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full" aria-label="Order book depth">
        <path d={area(bidPts)} fill={TRADE_COLORS.long} fillOpacity={0.18} stroke={TRADE_COLORS.long} strokeWidth={0.4} vectorEffect="non-scaling-stroke" />
        <path d={area(askPts)} fill={TRADE_COLORS.short} fillOpacity={0.18} stroke={TRADE_COLORS.short} strokeWidth={0.4} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute inset-x-[12px] bottom-[4px] flex justify-between text-[10px] text-white/40">
        <span>{fmtPrice(lo)}</span>
        <span>{fmtPrice(hi)}</span>
      </div>
    </div>
  );
}

/** Figma chart panel: interval / indicators / view tabs, OHLC legend, candles + volume, chart footer. */
export function PriceChart({ market }: { market: Market }) {
  const [interval, setChartInterval] = useState<ChartInterval>("1h");
  const [view, setView] = useState<View>("Price Chart");
  const [showVolume, setShowVolume] = useState(true);
  const [showPositions, setShowPositions] = useState(true);
  // Candles come ONLY from our backend (Hyperliquid history) + the WebSocket "candles" channel. No sample data.
  const history = useCandles(market.symbol, interval);
  const candles = useMemo(() => history.data ?? [], [history.data]);
  const hasData = candles.length > 0;
  const [hover, setHover] = useState<Candle | null>(null);
  // Forming candle from the WebSocket, tagged with its stream so a stale one never shows after switching.
  const streamKey = `${market.symbol}|${interval}`;
  const [liveLast, setLiveLast] = useState<{ key: string; c: Candle } | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const lastTime = useRef(0);

  // Indicators: chosen in the toolbar menu, drawn as line series over the candles.
  // "All symbols": one set for every market; "This symbol": a set per market.
  const [scope, setScope] = useState<IndicatorScope>("all");
  const [allSet, setAllSet] = useState<Set<string>>(NO_INDICATORS);
  const [bySymbol, setBySymbol] = useState<Record<string, Set<string>>>({});
  const active = scope === "all" ? allSet : (bySymbol[market.symbol] ?? NO_INDICATORS);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const barsRef = useRef<Candle[]>([]);
  const indRef = useRef(new Map<string, ISeriesApi<SeriesType>[]>());
  const activeRef = useRef(active);

  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  // The chart library is imported lazily; kept here so indicators can create series later.
  const libRef = useRef<ChartLib | null>(null);

  useEffect(() => {
    if (view !== "Price Chart" || !hasData) return;
    let cancelled = false;
    let dispose = () => {};

    // Loaded on demand: the chart library touches the browser, so it must not run during server rendering.
    import("lightweight-charts").then((lib) => {
      const { createChart, CrosshairMode, LineStyle, CandlestickSeries, HistogramSeries } = lib;
      const el = box.current;
      if (cancelled || !el) return;
      libRef.current = lib;

      const chart = createChart(el, {
        autoSize: true,
        layout: {
          background: { color: "transparent" },
          textColor: "rgba(255,255,255,0.5)",
          fontSize: 10,
          fontFamily: "inherit",
          // "Below chart" indicators get their own panes under the price, split by a faint line.
          panes: { separatorColor: "rgba(255,255,255,0.08)", separatorHoverColor: "rgba(153,128,74,0.3)" },
        },
        grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
        crosshair: { mode: CrosshairMode.Normal },
        // 4 decimals only for small non-zero prices (e.g. EUR/USD 1.0842); indicator axes like RSI keep 2.
        localization: { priceFormatter: (p: number) => fmtNum(p, p !== 0 && Math.abs(p) < 10 ? 4 : 2) },
        timeScale: { borderVisible: false, timeVisible: interval !== "D" && interval !== "W" },
        rightPriceScale: { borderVisible: false },
      });
      const series = chart.addSeries(CandlestickSeries, {
        upColor: TRADE_COLORS.long,
        downColor: TRADE_COLORS.short,
        wickUpColor: TRADE_COLORS.long,
        wickDownColor: TRADE_COLORS.short,
        borderVisible: false,
        priceLineColor: TRADE_COLORS.short,
        priceLineStyle: LineStyle.Dotted,
      });
      series.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
      lastTime.current = candles[candles.length - 1]?.time ?? 0;

      const volume = chart.addSeries(HistogramSeries, { priceScaleId: "", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      volume.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? "rgba(28,183,121,0.55)" : "rgba(225,64,64,0.55)",
        })),
      );

      chart.subscribeCrosshairMove((p) => {
        const d = p.time ? candles.find((c) => c.time === p.time) : undefined;
        setHover(d ?? null);
      });
      chart.timeScale().fitContent();
      chartRef.current = chart;
      seriesRef.current = series;
      volumeRef.current = volume;
      barsRef.current = candles.slice();
      indRef.current = new Map();
      syncIndicators();
      dispose = () => {
        chart.remove();
        chartRef.current = null;
        seriesRef.current = null;
        volumeRef.current = null;
        indRef.current = new Map();
      };
    });

    return () => {
      cancelled = true;
      dispose();
    };
  }, [candles, interval, view, hasData]);

  useEffect(() => {
    volumeRef.current?.applyOptions({ visible: showVolume });
  }, [showVolume, view, candles]);

  // Adds / removes indicator series to match `active`, and redraws them from the current bars.
  // Overlays sit on the price pane; each "below chart" indicator gets its own pane (and axis) underneath.
  function syncIndicators() {
    const chart = chartRef.current;
    const lib = libRef.current;
    if (!chart || !lib) return;
    const on = activeRef.current;
    const byId = new Map(INDICATORS.map((d) => [d.id, d]));

    // Drop switched-off overlays, and every panel (re-added below in order so pane indexes stay tidy).
    for (const [id, list] of indRef.current) {
      if (on.has(id) && byId.get(id)?.kind === "overlay") continue;
      list.forEach((ls) => chart.removeSeries(ls));
      indRef.current.delete(id);
    }
    for (let i = chart.panes().length - 1; i > 0; i--) if (chart.panes()[i].getSeries().length === 0) chart.removePane(i);

    let pane = 0;
    for (const def of INDICATORS) {
      if (!on.has(def.id)) continue;
      let list = indRef.current.get(def.id);
      if (!list) {
        const paneIndex = def.kind === "panel" ? ++pane : 0;
        list = def.lines.map((l): ISeriesApi<SeriesType> =>
          l.type === "histogram"
            ? chart.addSeries(lib.HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, paneIndex)
            : chart.addSeries(lib.LineSeries, { color: l.color, lineWidth: 1, priceLineVisible: false, lastValueVisible: def.kind === "panel", crosshairMarkerVisible: false }, paneIndex),
        );
        const guideOn = list[def.lines.findIndex((l) => l.type !== "histogram")];
        def.guides?.forEach((price) => guideOn.createPriceLine({ price, color: "rgba(255,255,255,0.2)", lineWidth: 1, lineStyle: lib.LineStyle.Dashed, axisLabelVisible: false }));
        indRef.current.set(def.id, list);
      }
      def.compute(barsRef.current).forEach((pts, i) => list![i].setData(toData(pts)));
    }

    // Price keeps most of the height: 3 parts for the price pane, 1 for each indicator pane.
    chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 3 : 1));
  }

  useEffect(() => {
    activeRef.current = active;
    syncIndicators();
  }, [active]);


  const updateActive = (fn: (prev: Set<string>) => Set<string>) =>
    scope === "all" ? setAllSet(fn) : setBySymbol((p) => ({ ...p, [market.symbol]: fn(p[market.symbol] ?? NO_INDICATORS) }));
  const toggleIndicator = (id: string, on: boolean) =>
    updateActive((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const changeScope = (next: IndicatorScope) => {
    // Switching to "This symbol" starts from what is on the chart now.
    if (next === "symbol" && !bySymbol[market.symbol]) setBySymbol((p) => ({ ...p, [market.symbol]: new Set(allSet) }));
    setScope(next);
  };

  useLiveCandle(market.symbol, interval, hasData && view === "Price Chart", (c) => {
    // The chart only accepts the newest bar (same time = update, later time = new bar).
    if (c.time < lastTime.current) return;
    lastTime.current = c.time;
    const time = c.time as UTCTimestamp;
    seriesRef.current?.update({ time, open: c.open, high: c.high, low: c.low, close: c.close });
    volumeRef.current?.update({ time, value: c.volume, color: c.close >= c.open ? "rgba(28,183,121,0.55)" : "rgba(225,64,64,0.55)" });
    setLiveLast({ key: streamKey, c });
    const bars = barsRef.current;
    if (bars.length && bars[bars.length - 1].time === c.time) bars[bars.length - 1] = c;
    else bars.push(c);
    for (const def of INDICATORS) {
      const list = indRef.current.get(def.id);
      if (!list) continue;
      def.compute(bars).forEach((pts, i) => {
        const lastPt = pts[pts.length - 1];
        if (lastPt) list[i].update(toData([lastPt])[0]);
      });
    }
  });

  const zoom = (factor: number) => {
    const ts = chartRef.current?.timeScale();
    const r = ts?.getVisibleLogicalRange();
    if (!ts || !r) return;
    const mid = (r.from + r.to) / 2;
    const half = ((r.to - r.from) / 2) * factor;
    ts.setVisibleLogicalRange({ from: mid - half, to: mid + half });
  };
  const fit = () => chartRef.current?.timeScale().fitContent();
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : panel.current?.requestFullscreen());
  const [isFull, setIsFull] = useState(false);

  // Entering / leaving full screen changes the chart width; without a re-fit the candles keep their old
  // spacing and crowd into one side. Re-fit once the new size is applied (next frame).
  useEffect(() => {
    const onChange = () => {
      setIsFull(document.fullscreenElement === panel.current);
      requestAnimationFrame(() => chartRef.current?.timeScale().fitContent());
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const last = candles[candles.length - 1];
  const o: Candle | undefined = hover ?? (liveLast?.key === streamKey ? liveLast.c : last);
  const px = (n: number | undefined) => (n === undefined ? "—" : `$${fmtPrice(n)}`);

  return (
    // Full screen: the see-through panel tint would sit on the black browser backdrop, so use a solid colour.
    <section ref={panel} aria-label="Price chart" className="relative flex h-[449px] flex-col bg-gold-accent/[0.09] [&:fullscreen]:bg-[#16140f]">
      {/* Toolbar */}
      <div className="flex h-[47px] shrink-0 items-center gap-[12px] overflow-x-auto px-[16px] text-[12px] text-white/50 [scrollbar-width:none]">
        <div role="radiogroup" aria-label="Interval" className="flex items-center gap-[10px]">
          {CHART_INTERVALS.map((i) => (
            <button key={i} type="button" role="radio" aria-checked={i === interval} onClick={() => setChartInterval(i)} className={cn("leading-none", i === interval ? "text-white" : "hover:text-white/80")}>
              {i}
            </button>
          ))}
          <ChevronDown aria-hidden className="h-[10px] w-[10px]" />
        </div>
        <span aria-hidden className="h-[18px] w-px bg-white/10" />
        <button
          type="button"
          aria-haspopup="dialog"
          disabled={view !== "Price Chart"}
          onClick={() => setIndicatorsOpen(true)}
          className="flex items-center gap-[5px] whitespace-nowrap text-white hover:text-gold-accent disabled:opacity-40"
        >
          <Sigma aria-hidden className="h-[13px] w-[13px]" /> Indicators
          {active.size > 0 && <span className="bg-gold-accent/20 px-[4px] text-[10px] leading-[14px]">{active.size}</span>}
        </button>

        <div role="tablist" aria-label="Chart view" className="ml-auto flex items-center gap-[4px]">
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={v === view}
              onClick={() => setView(v)}
              className={cn("whitespace-nowrap border-b px-[6px] py-[3px] text-[10px]", v === view ? "border-gold-accent text-gold-accent" : "border-transparent hover:text-white/80")}
            >
              {v}
            </button>
          ))}
        </div>
        <span aria-hidden className="h-[18px] w-px bg-white/10" />
        <div className="flex items-center gap-[10px] text-white/70">
          <Keyboard aria-label="Keyboard shortcuts" className="h-[16px] w-[16px]" strokeWidth={1.5} />
          <button type="button" onClick={fit} aria-label="Reset view" className="hover:text-white">
            <RotateCw className="h-[15px] w-[15px]" strokeWidth={1.5} />
          </button>
          <button type="button" onClick={fullscreen} aria-label={isFull ? "Exit full screen" : "Full screen"} className="hover:text-white">
            {isFull ? <Minimize className="h-[15px] w-[15px]" strokeWidth={1.5} /> : <Maximize className="h-[15px] w-[15px]" strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {/* OHLC legend (follows the crosshair) */}
      <p className="flex shrink-0 flex-wrap items-center gap-x-[8px] px-[16px] text-[12px] leading-none text-white/50">
        <MarketIcon symbol={market.symbol} icon={market.icon} size={16} />
        <span className="text-white">{market.symbol}</span> {interval.toUpperCase()} USD <span className="text-white/20">|</span> Trade-price candles
        <span>
          O <span className="text-white">{px(o?.open)}</span>
        </span>
        <span>
          H <span className="text-trade-long">{px(o?.high)}</span>
        </span>
        <span>
          L <span className="text-trade-short">{px(o?.low)}</span>
        </span>
        <span>
          C <span className="text-white">{px(o?.close)}</span>
        </span>
        <span className="ml-auto flex items-center gap-[5px] text-[10px]">
          {history.isPending ? (
            "Loading…"
          ) : history.isError ? (
            <>
              <span aria-hidden className="h-[6px] w-[6px] rounded-full bg-trade-short" /> Backend unavailable
            </>
          ) : (
            <>
              <span aria-hidden className="h-[6px] w-[6px] rounded-full bg-trade-long" /> Live
            </>
          )}
        </span>
      </p>

      {active.size > 0 && (
        <p className="flex shrink-0 flex-wrap gap-x-[12px] px-[16px] pt-[6px] text-[10px] leading-none">
          {INDICATORS.filter((d) => active.has(d.id)).map((d) => (
            <button key={d.id} type="button" onClick={() => setIndicatorsOpen(true)} style={{ color: d.lines.find((l) => l.color)?.color }} className="hover:underline">
              {d.label}
            </button>
          ))}
        </p>
      )}

      <IndicatorsDialog
        open={indicatorsOpen}
        onClose={() => setIndicatorsOpen(false)}
        active={active}
        onToggle={toggleIndicator}
        onClear={() => updateActive(() => new Set())}
        scope={scope}
        onScope={changeScope}
        symbol={market.symbol}
      />

      <div className="relative min-h-0 flex-1">
        {view === "Price Chart" ? (
          <>
            <div ref={box} className="absolute inset-0" />
            {!hasData && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-[10px] px-[24px] text-center text-[12px] text-white/50">
                {history.isPending ? (
                  <span>Loading {market.symbol} candles from the backend…</span>
                ) : history.isError ? (
                  <>
                    <span className="text-trade-short">Could not load {market.symbol} candles from the backend.</span>
                    <span className="max-w-[420px] text-[11px] text-white/40">{(history.error as Error)?.message}</span>
                    <button type="button" onClick={() => history.refetch()} className="bg-gold-accent/10 px-[12px] py-[6px] text-white hover:bg-gold-accent/20">
                      {history.isFetching ? "Retrying…" : "Retry"}
                    </button>
                  </>
                ) : (
                  <span>The backend returned no candles for {market.symbol} on {interval.toUpperCase()}.</span>
                )}
              </div>
            )}
          </>
        ) : (
          <DepthChart symbol={market.symbol} />
        )}
      </div>

      {/* Footer */}
      <div className="flex h-[50px] shrink-0 items-center gap-[16px] border-t border-white/[0.06] px-[16px]">
        <Checkbox checked={showPositions} onChange={setShowPositions} label="My Positions" size="text-[10px]" />
        <Checkbox checked={showVolume} onChange={setShowVolume} label="Volume" size="text-[10px]" />
        <span className="flex items-center gap-[4px] text-[10px] text-white/50">
          <Menu aria-hidden className="h-[14px] w-[14px]" /> Chart Settings
        </span>
        <div className="flex items-center gap-[8px]">
          <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom out" disabled={view !== "Price Chart"} className="flex h-[26px] w-[26px] items-center justify-center bg-gold-accent/10 text-white/60 hover:text-white disabled:opacity-40">
            <Minus className="h-[12px] w-[12px]" />
          </button>
          <button type="button" onClick={() => zoom(0.8)} aria-label="Zoom in" disabled={view !== "Price Chart"} className="flex h-[26px] w-[26px] items-center justify-center bg-gold-accent/10 text-white/60 hover:text-white disabled:opacity-40">
            <Plus className="h-[12px] w-[12px]" />
          </button>
        </div>
        <button type="button" onClick={fit} disabled={view !== "Price Chart"} className="text-[10px] text-white/50 hover:text-white disabled:opacity-40">
          Fit
        </button>
      </div>
    </section>
  );
}
