"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Keyboard, Maximize, Menu, Minus, Plus, RotateCw, Sigma } from "lucide-react";
import type { IChartApi, ISeriesApi, UTCTimestamp } from "lightweight-charts";
import { cn } from "@/lib/utils";
import { CHART_INTERVALS, TRADE_COLORS, asks, bids, fmtNum, fmtPrice, makeCandles, priceScale, type Candle, type ChartInterval, type Market } from "./data";
import { Checkbox, MarketIcon } from "./ui";

const VIEWS = ["Price Chart", "Depth"] as const;
type View = (typeof VIEWS)[number];

/** Cumulative order-book depth: bids (green) left of the mid price, asks (red) right. */
function DepthChart({ k }: { k: number }) {
  const bidPts = [...bids].reverse(); // lowest → highest price
  const askPts = [...asks].reverse(); // lowest → highest price
  const lo = bidPts[0].price;
  const hi = askPts[askPts.length - 1].price;
  const maxTotal = Math.max(bids[bids.length - 1].total, asks[0].total);
  const x = (p: number) => ((p - lo) / (hi - lo)) * 100;
  const y = (t: number) => 100 - (t / maxTotal) * 92;
  const area = (pts: { price: number; total: number }[], baseX: number) =>
    `M${baseX},100 ` + pts.map((p) => `L${x(p.price)},${y(p.total)}`).join(" ") + ` L${x(pts[pts.length - 1].price)},100 Z`;
  const bidArea = area([...bidPts].reverse(), x(bidPts[bidPts.length - 1].price));
  const askArea = area(askPts, x(askPts[0].price));

  return (
    <div className="relative h-full w-full px-[12px] pb-[24px] pt-[8px]">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full" aria-label="Order book depth">
        <path d={bidArea} fill={TRADE_COLORS.long} fillOpacity={0.18} stroke={TRADE_COLORS.long} strokeWidth={0.4} vectorEffect="non-scaling-stroke" />
        <path d={askArea} fill={TRADE_COLORS.short} fillOpacity={0.18} stroke={TRADE_COLORS.short} strokeWidth={0.4} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute inset-x-[12px] bottom-[4px] flex justify-between text-[10px] text-white/40">
        <span>{fmtPrice(lo * k)}</span>
        <span>{fmtPrice(hi * k)}</span>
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
  const k = priceScale(market);
  const candles = useMemo(
    () => makeCandles(interval).map((c) => ({ ...c, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k })),
    [interval, k],
  );
  const [hover, setHover] = useState<Candle | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  useEffect(() => {
    if (view !== "Price Chart") return;
    let cancelled = false;
    let dispose = () => {};

    // Loaded on demand: the chart library touches the browser, so it must not run during server rendering.
    import("lightweight-charts").then(({ createChart, CrosshairMode, LineStyle }) => {
      const el = box.current;
      if (cancelled || !el) return;

      const chart = createChart(el, {
        autoSize: true,
        layout: { background: { color: "transparent" }, textColor: "rgba(255,255,255,0.5)", fontSize: 10, fontFamily: "inherit" },
        grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
        crosshair: { mode: CrosshairMode.Normal },
        localization: { priceFormatter: (p: number) => fmtNum(p, p < 10 ? 4 : 2) },
        timeScale: { borderVisible: false, timeVisible: interval !== "D" && interval !== "W" },
        rightPriceScale: { borderVisible: false },
      });
      const series = chart.addCandlestickSeries({
        upColor: TRADE_COLORS.long,
        downColor: TRADE_COLORS.short,
        wickUpColor: TRADE_COLORS.long,
        wickDownColor: TRADE_COLORS.short,
        borderVisible: false,
        priceLineColor: TRADE_COLORS.short,
        priceLineStyle: LineStyle.Dotted,
      });
      series.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })));

      const volume = chart.addHistogramSeries({ priceScaleId: "", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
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
      volumeRef.current = volume;
      dispose = () => {
        chart.remove();
        chartRef.current = null;
        volumeRef.current = null;
      };
    });

    return () => {
      cancelled = true;
      dispose();
    };
  }, [candles, interval, view]);

  useEffect(() => {
    volumeRef.current?.applyOptions({ visible: showVolume });
  }, [showVolume, view, candles]);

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

  const last = candles[candles.length - 1];
  const o = hover ?? last;

  return (
    <section ref={panel} aria-label="Price chart" className="flex h-[449px] flex-col bg-gold-accent/[0.09]">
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
        {/* shortcut: indicators have no design yet; the button is shown but inert. */}
        <button type="button" disabled className="flex items-center gap-[5px] whitespace-nowrap text-white disabled:cursor-default">
          <Sigma aria-hidden className="h-[13px] w-[13px]" /> Indicators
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
          <button type="button" onClick={fullscreen} aria-label="Full screen" className="hover:text-white">
            <Maximize className="h-[15px] w-[15px]" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* OHLC legend (follows the crosshair) */}
      <p className="flex shrink-0 flex-wrap items-center gap-x-[8px] px-[16px] text-[12px] leading-none text-white/50">
        <MarketIcon symbol={market.symbol} icon={market.icon} size={16} />
        <span className="text-white">{market.symbol}</span> {interval.toUpperCase()} USD <span className="text-white/20">|</span> Trade-price candles
        <span>
          O <span className="text-white">${fmtPrice(o.open)}</span>
        </span>
        <span>
          H <span className="text-trade-long">${fmtPrice(o.high)}</span>
        </span>
        <span>
          L <span className="text-trade-short">${fmtPrice(o.low)}</span>
        </span>
        <span>
          C <span className="text-white">${fmtPrice(o.close)}</span>
        </span>
      </p>

      <div className="relative min-h-0 flex-1">{view === "Price Chart" ? <div ref={box} className="absolute inset-0" /> : <DepthChart k={k} />}</div>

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
