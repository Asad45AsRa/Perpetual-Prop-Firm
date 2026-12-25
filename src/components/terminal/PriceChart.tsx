"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, Brush, ChevronDown, Crosshair, Keyboard, Maximize, Menu, Minimize, Minus, MoveUpRight, Palette, Plus, RotateCw, Rows4, Ruler, Sigma, Slash, Smile, Trash2, Type, Undo2, Waypoints } from "lucide-react";
import type { IChartApi, ISeriesApi, SeriesType, UTCTimestamp } from "lightweight-charts";
import { cn } from "@/lib/utils";
import { CHART_INTERVALS, TRADE_COLORS, fmtNum, fmtPrice, type Candle, type ChartInterval, type Market } from "./data";
import { INDICATORS, type Point } from "./indicators";
import { IndicatorsDialog, type IndicatorScope } from "./IndicatorsDialog";
import { useCandles, useLiveCandle } from "./marketData";
import { Checkbox, MarketIcon } from "./ui";
import { DepthChart } from "./DepthChart";
import { FundingChart } from "./FundingChart";
import { ThemeDialog, useTabState, useTradingPrefs } from "./TradingPrefs";
import { ShortcutsDialog, useHotkey } from "./hotkeys";
import { TradeMarkersPrimitive, type MarkCluster, type TradeMark } from "./tradeMarkers";
import { CLICKS, DrawingsPrimitive, loadDrawings, saveDrawings, type DrawPoint, type DrawTool, type Drawing } from "./chartDrawings";

const toData = (pts: Point[]) => pts.map((q) => ({ time: q.time as UTCTimestamp, value: q.value, ...(q.color ? { color: q.color } : {}) }));
const NO_INDICATORS = new Set<string>();
const NO_TRADES: TradeMark[] = [];
type ChartLib = typeof import("lightweight-charts");

const GRID = "rgba(255,255,255,0.04)";
/** Grid, price scale and crosshair options from the Chart Settings popup. */
const chartLook = (lib: ChartLib, p: { chartGrid: boolean; chartLog: boolean; chartMagnet: boolean }) => ({
  grid: { vertLines: { color: GRID, visible: p.chartGrid }, horzLines: { color: GRID, visible: p.chartGrid } },
  crosshair: { mode: p.chartMagnet ? lib.CrosshairMode.Magnet : lib.CrosshairMode.Normal },
  rightPriceScale: { borderVisible: false, mode: p.chartLog ? lib.PriceScaleMode.Logarithmic : lib.PriceScaleMode.Normal },
});

const SETTINGS = [
  { key: "chartGrid", label: "Grid lines" },
  { key: "chartLog", label: "Log price scale" },
  { key: "chartMagnet", label: "Snap crosshair to candles" },
  { key: "chartClick", label: "Click chart to set limit price" },
] as const;

/** Footer "Chart Settings" popup; choices are saved in this browser. */
function ChartSettings({ disabled, open, setOpen }: { disabled: boolean; open: boolean; setOpen: (v: boolean | ((v: boolean) => boolean)) => void }) {
  const [prefs, setPref] = useTradingPrefs();
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, setOpen]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={cn("flex items-center gap-[4px] text-[10px] hover:text-white disabled:opacity-40", open ? "text-white" : "text-white/50")}
      >
        <Menu aria-hidden className="h-[14px] w-[14px]" /> Chart Settings
      </button>
      {open && (
        <>
          <div aria-hidden className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Chart settings"
            className="absolute bottom-[26px] left-0 z-30 flex w-[230px] flex-col gap-[10px] border border-gold-accent/20 [background:linear-gradient(rgb(var(--accent,153_128_74)/0.11),rgb(var(--accent,153_128_74)/0.11)),#0F0F0F] p-[12px] shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
          >
            <p className="text-[12px] text-white">Chart settings</p>
            {SETTINGS.map((s) => (
              <Checkbox key={s.key} checked={prefs[s.key]} onChange={(v) => setPref(s.key, v)} label={s.label} size="text-[11px]" />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Right-click menu on the price chart (Hyperliquid style). Closes on a pick, Esc, scroll or a click elsewhere. */
function ChartMenu({ at, items, onClose }: { at: { x: number; y: number }; items: { label: string; run: () => void; disabled?: boolean; divider?: boolean }[]; onClose: () => void }) {
  const ref = useRef<HTMLUListElement>(null);
  // The chart re-renders on every price tick: set up once, read the latest onClose through a ref
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const close = () => closeRef.current();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, []);
  // Keep the menu on screen near the right / bottom edges
  const left = Math.min(at.x, window.innerWidth - 240);
  const top = Math.min(at.y, window.innerHeight - items.length * 36 - 20);
  return (
    <>
      <div aria-hidden className="fixed inset-0 z-[60]" onClick={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())} />
      <ul ref={ref} role="menu" aria-label="Chart actions" style={{ left, top }} className="fixed z-[61] w-[230px] border border-gold-accent/20 [background:linear-gradient(rgb(var(--accent,153_128_74)/0.11),rgb(var(--accent,153_128_74)/0.11)),#0F0F0F] py-[4px] shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        {items.map((it) => (
          <li key={it.label} role="none" className={cn(it.divider && "mt-[4px] border-t border-white/[0.08] pt-[4px]")}>
            <button
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                it.run();
                onClose();
              }}
              className="w-full px-[14px] py-[8px] text-left text-[12px] text-white/85 outline-none hover:bg-gold-accent/10 focus:bg-gold-accent/10 disabled:text-white/30 disabled:hover:bg-transparent"
            >
              {it.label}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

const VIEWS = ["Price Chart", "Depth", "Funding"] as const;
type View = (typeof VIEWS)[number];

/** Figma chart panel: interval / indicators / view tabs, OHLC legend, candles + volume, chart footer. */
export function PriceChart({ market, onPickPrice, trades = NO_TRADES }: { market: Market; onPickPrice?: (price: number) => void; trades?: TradeMark[] }) {
  // Preference "Click chart to set limit price": read through a ref, the chart subscription is set up once
  const [prefs] = useTradingPrefs();
  const pickRef = useRef<((price: number) => void) | undefined>(undefined);
  pickRef.current = prefs.chartClick ? onPickPrice : undefined;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const [interval, setChartInterval] = useTabState<ChartInterval>("interval", "1h", CHART_INTERVALS);
  const [view, setView] = useState<View>("Price Chart");
  const [showVolume, setShowVolume] = useState(true);
  const [showPositions, setShowPositions] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; price: number | null } | null>(null);
  useHotkey("?", () => setKeysOpen(true));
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
  // B / S execution markers of the selected account on this market (re-applied when fills, candles or the forming bar change)
  const markersRef = useRef<TradeMarkersPrimitive | null>(null);
  const [markTip, setMarkTip] = useState<MarkCluster | null>(null);
  const tradesRef = useRef(trades);
  tradesRef.current = showPositions ? trades : NO_TRADES; // "My Positions" off hides the fill marks
  const applyMarks = () => markersRef.current?.setMarks(tradesRef.current, barsRef.current.map((b) => b.time));
  // Drawing tools: saved per market in this browser; the one being placed follows the pointer until its last click.
  const [tool, setTool] = useState<DrawTool>("cursor");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [textAt, setTextAt] = useState<{ x: number; y: number; point: DrawPoint } | null>(null);
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const drawRef = useRef<DrawingsPrimitive | null>(null);
  const draw = useRef({ tool: "cursor" as DrawTool, items: [] as Drawing[], pts: [] as DrawPoint[], hover: null as DrawPoint | null, measure: null as Drawing | null, emoji: EMOJIS[0], stroke: null as DrawPoint[] | null });
  draw.current.tool = tool;
  draw.current.items = drawings;
  draw.current.emoji = emoji;
  const syncDrawings = () => {
    const d = draw.current;
    let draft: Drawing | null = null;
    if (d.stroke) draft = { id: "draft", type: "brush", pts: d.stroke };
    else if (d.pts.length && d.hover && d.tool !== "cursor") draft = shapeOf(d.tool, [...d.pts, d.hover], "draft");
    drawRef.current?.set(d.measure ? [...d.items, d.measure] : d.items, draft);
  };
  const commitDrawings = (next: Drawing[]) => {
    setDrawings(next);
    saveDrawings(market.symbol, next);
  };
  const commitRef = useRef(commitDrawings);
  commitRef.current = commitDrawings;
  const resetDraft = () => {
    draw.current.pts = [];
    draw.current.measure = null;
    draw.current.stroke = null;
    setTextAt(null);
  };
  const pickTool = (t: DrawTool) => {
    resetDraft();
    setTool(t);
  };
  const finish = () => {
    draw.current.tool = "cursor"; // at once: a click arriving right after must not start a new shape
    setTool("cursor");
  };
  // Chart click while a tool is active: place a point (read through a ref, the chart subscription is set up once)
  const drawClick = useRef<(x: number, y: number) => boolean>(() => false);
  drawClick.current = (x, y) => {
    const d = draw.current;
    if (d.measure) {
      d.measure = null; // a finished measurement disappears on the next click
      syncDrawings();
      if (d.tool === "cursor") return true;
    }
    if (d.tool === "cursor") return false;
    if (d.tool === "brush") return true; // strokes come from press-and-drag
    const point = drawRef.current?.pointAt(x, y);
    if (!point) return true;
    const t = d.tool;
    if (t === "text") {
      setTextAt({ x, y, point });
      return true;
    }
    if (t === "emoji") {
      commitDrawings([...d.items, { id: crypto.randomUUID(), type: "emoji", a: point, text: d.emoji }]);
      finish();
      return true;
    }
    d.pts = [...d.pts, point];
    d.hover = point;
    if (d.pts.length < CLICKS[t]) {
      syncDrawings();
      return true;
    }
    const done = shapeOf(t, d.pts, crypto.randomUUID());
    d.pts = [];
    if (done && t === "measure") d.measure = done;
    else if (done) commitDrawings([...d.items, done]);
    finish();
    syncDrawings();
    return true;
  };
  useEffect(() => {
    resetDraft();
    setDrawings(loadDrawings(market.symbol));
  }, [market.symbol]);
  useEffect(() => syncDrawings(), [drawings, tool]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      resetDraft();
      setTool("cursor");
      syncDrawings();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // The chart library is imported lazily; kept here so indicators can create series later.
  const libRef = useRef<ChartLib | null>(null);

  useEffect(() => {
    if (view !== "Price Chart" || !hasData) return;
    let cancelled = false;
    let dispose = () => {};

    // Loaded on demand: the chart library touches the browser, so it must not run during server rendering.
    import("lightweight-charts").then((lib) => {
      const { createChart, LineStyle, CandlestickSeries, HistogramSeries } = lib;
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
        ...chartLook(lib, prefsRef.current),
        // 4 decimals only for small non-zero prices (e.g. EUR/USD 1.0842); indicator axes like RSI keep 2.
        localization: { priceFormatter: (p: number) => fmtNum(p, p !== 0 && Math.abs(p) < 10 ? 4 : 2) },
        timeScale: { borderVisible: false, timeVisible: interval !== "D" && interval !== "W" },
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

      chart.subscribeClick((p) => {
        // While drawing (or dismissing a measurement) a click places a point instead of picking a limit price
        if (draw.current.tool !== "cursor" || draw.current.measure) return;
        if (!p.point || !pickRef.current) return;
        const price = series.coordinateToPrice(p.point.y);
        if (price != null && Number(price) > 0) pickRef.current(+Number(price).toFixed(Number(price) < 10 ? 4 : 1));
      });
      // Drawing points come from the browser's own clicks: the chart's click event drops a second click that follows
      // quickly (it waits for a double-click), which would lose points placed fast. Only the price pane takes points.
      const onDrawClick = (e: MouseEvent) => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        const paneH = chart.panes()[0]?.getHeight() ?? r.height;
        if (x >= 0 && y >= 0 && x <= chart.timeScale().width() && y <= paneH) drawClick.current(x, y);
      };
      el.addEventListener("click", onDrawClick);
      // Brush: press, drag, release. Chart panning is paused during the stroke so the drag draws instead of scrolling.
      const local = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };
      const onBrushDown = (e: PointerEvent) => {
        if (draw.current.tool !== "brush") return;
        const { x, y } = local(e);
        const pt = drawRef.current?.pointAt(x, y);
        if (!pt) return;
        chart.applyOptions({ handleScroll: false, handleScale: false });
        draw.current.stroke = [pt];
        el.setPointerCapture(e.pointerId);
      };
      const onBrushMove = (e: PointerEvent) => {
        const stroke = draw.current.stroke;
        if (!stroke) return;
        const { x, y } = local(e);
        const pt = drawRef.current?.pointAt(x, y);
        if (pt) stroke.push(pt);
        syncDrawings();
      };
      const onBrushUp = () => {
        const stroke = draw.current.stroke;
        if (!stroke) return;
        draw.current.stroke = null;
        chart.applyOptions({ handleScroll: true, handleScale: true });
        if (stroke.length > 1) commitRef.current([...draw.current.items, { id: crypto.randomUUID(), type: "brush", pts: stroke.filter((_, i) => i % 2 === 0 || i === stroke.length - 1) }]);
        finish();
        syncDrawings();
      };
      el.addEventListener("pointerdown", onBrushDown);
      el.addEventListener("pointermove", onBrushMove);
      el.addEventListener("pointerup", onBrushUp);
      chart.subscribeCrosshairMove((p) => {
        const d = p.time ? candles.find((c) => c.time === p.time) : undefined;
        setHover(d ?? null);
        // B / S marker under the pointer (hover, or tap on touch screens): show its fill details
        const c = p.point ? (markersRef.current?.clusterAt(p.point.x, p.point.y) ?? null) : null;
        setMarkTip((prev) => (prev?.fills[0]?.id === c?.fills[0]?.id && prev?.x === c?.x && prev?.y === c?.y ? prev : c));
        // Second point of a trend line / ray / measure follows the pointer
        if (draw.current.pts.length && p.point) {
          draw.current.hover = drawRef.current?.pointAt(p.point.x, p.point.y) ?? draw.current.hover;
          syncDrawings();
        }
      });
      chart.timeScale().fitContent();
      // A few empty bars on the right so the newest candle (and a B / S marker on it) is not under the price label
      chart.timeScale().scrollToPosition(Math.max(4, Math.ceil(30 / chart.timeScale().options().barSpacing)), false);
      chartRef.current = chart;
      seriesRef.current = series;
      volumeRef.current = volume;
      barsRef.current = candles.slice();
      const markers = new TradeMarkersPrimitive();
      series.attachPrimitive(markers);
      markersRef.current = markers;
      applyMarks();
      const drawLayer = new DrawingsPrimitive(() => barsRef.current.map((b) => b.time));
      series.attachPrimitive(drawLayer);
      drawRef.current = drawLayer;
      syncDrawings();
      indRef.current = new Map();
      syncIndicators();
      dispose = () => {
        el.removeEventListener("click", onDrawClick);
        el.removeEventListener("pointerdown", onBrushDown);
        el.removeEventListener("pointermove", onBrushMove);
        el.removeEventListener("pointerup", onBrushUp);
        chart.remove();
        chartRef.current = null;
        seriesRef.current = null;
        volumeRef.current = null;
        markersRef.current = null;
        drawRef.current = null;
        indRef.current = new Map();
      };
    });

    return () => {
      cancelled = true;
      dispose();
    };
  }, [candles, interval, view, hasData]);

  // Chart settings popup: applied live to the open chart (and at creation through prefsRef)
  useEffect(() => {
    if (chartRef.current && libRef.current) chartRef.current.applyOptions(chartLook(libRef.current, prefs));
  }, [prefs]);

  useEffect(() => {
    volumeRef.current?.applyOptions({ visible: showVolume });
  }, [showVolume, view, candles]);

  useEffect(() => applyMarks(), [trades, showPositions]);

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
    else {
      bars.push(c);
      applyMarks(); // a fill on the new bar moves onto it
    }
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
    <section ref={panel} aria-label="Price chart" className="relative flex h-[449px] flex-col bg-gold-accent/[0.09] [&:fullscreen]:[background:linear-gradient(rgb(var(--accent)/0.09),rgb(var(--accent)/0.09)),#0F0F0F]">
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
          <button type="button" onClick={() => setThemeOpen(true)} aria-label="Customize terminal colors" className="hover:text-white">
            <Palette className="h-[16px] w-[16px]" strokeWidth={1.5} />
          </button>
          <button type="button" onClick={() => setKeysOpen(true)} aria-label="Keyboard shortcuts" className="hover:text-white">
            <Keyboard className="h-[16px] w-[16px]" strokeWidth={1.5} />
          </button>
          <button type="button" onClick={fit} aria-label="Reset view" className="hover:text-white">
            <RotateCw className="h-[15px] w-[15px]" strokeWidth={1.5} />
          </button>
          <button type="button" onClick={fullscreen} aria-label={isFull ? "Exit full screen" : "Full screen"} className="hover:text-white">
            {isFull ? <Minimize className="h-[15px] w-[15px]" strokeWidth={1.5} /> : <Maximize className="h-[15px] w-[15px]" strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {/* OHLC legend (follows the crosshair). One line; scrolls sideways on narrow screens. */}
      <p className={cn("flex shrink-0 items-center gap-x-[8px] overflow-x-auto whitespace-nowrap px-[16px] py-[2px] text-[12px] leading-none text-white/50 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", view === "Funding" && "hidden")}>
        <MarketIcon symbol={market.symbol} icon={market.icon} fallbacks={market.logoFallbacks} size={16} />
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
        <span className="ml-auto flex shrink-0 items-center gap-[5px] pl-[8px] text-[10px]">
          {history.isPending ? (
            "Loading…"
          ) : history.isError ? (
            <>
              <span aria-hidden className="h-[6px] w-[6px] rounded-full bg-trade-short" /> Backend unavailable
            </>
          ) : (
            <>
              <span aria-hidden className="h-[6px] w-[6px] rounded-full bg-trade-long" /> Connected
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

      <ShortcutsDialog open={keysOpen} onClose={() => setKeysOpen(false)} />
      <ThemeDialog open={themeOpen} onClose={() => setThemeOpen(false)} />
      {menu && (
        <ChartMenu
          at={menu}
          onClose={() => setMenu(null)}
          items={[
            { label: menu.price === null ? "Copy price" : `Copy price ${fmtPrice(menu.price)}`, disabled: menu.price === null, run: () => void navigator.clipboard?.writeText(fmtPrice(menu.price!).replace(/,/g, "")) },
            { label: "Remove drawings", disabled: drawings.length === 0, run: () => commitDrawings([]), divider: true },
            { label: "Remove indicators", disabled: active.size === 0, run: () => updateActive(() => new Set()) },
            { label: showPositions ? "Hide marks on bars" : "Show marks on bars", run: () => setShowPositions((v) => !v), divider: true },
            { label: "Settings…", run: () => setSettingsOpen(true), divider: true },
          ]}
        />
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
            <DrawToolbar
              tool={tool}
              onTool={pickTool}
              emoji={emoji}
              onEmoji={(e) => {
                setEmoji(e);
                pickTool("emoji");
              }}
              canUndo={drawings.length > 0}
              onUndo={() => commitDrawings(drawings.slice(0, -1))}
              onClear={() => commitDrawings([])}
            />
            <div
              className={cn("absolute inset-y-0 left-[36px] right-0", tool !== "cursor" && "cursor-crosshair")}
              onContextMenu={(e) => {
                e.preventDefault();
                const r = box.current?.getBoundingClientRect();
                const price = r ? (seriesRef.current?.coordinateToPrice(e.clientY - r.top) ?? null) : null;
                setMenu({ x: e.clientX, y: e.clientY, price: price === null ? null : Number(price) });
              }}
            >
              <div ref={box} className="absolute inset-0" />
              {markTip && <MarkTooltip tip={markTip} />}
              {textAt && (
                <input
                  autoFocus
                  aria-label="Chart text"
                  placeholder="Text, then Enter"
                  maxLength={80}
                  className="absolute z-10 w-[160px] border border-gold-accent/50 bg-[#16140f] px-[6px] py-[3px] text-[12px] text-white outline-none"
                  style={{ left: textAt.x, top: textAt.y - 12 }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const text = e.currentTarget.value.trim();
                      if (text) commitDrawings([...drawings, { id: crypto.randomUUID(), type: "text", a: textAt.point, text }]);
                      pickTool("cursor");
                    }
                  }}
                  onBlur={() => pickTool("cursor")}
                />
              )}
            </div>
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
          view === "Depth" ? <DepthChart market={market} /> : <FundingChart market={market} />
        )}
      </div>

      {/* Footer */}
      <div className="flex h-[50px] shrink-0 items-center gap-[16px] border-t border-white/[0.06] px-[16px]">
        <Checkbox checked={showPositions} onChange={setShowPositions} label="My Positions" size="text-[10px]" />
        <Checkbox checked={showVolume} onChange={setShowVolume} label="Volume" size="text-[10px]" />
        <ChartSettings disabled={view !== "Price Chart"} open={settingsOpen} setOpen={setSettingsOpen} />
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
//ada

const utc = (sec: number) => `${new Date(sec * 1000).toISOString().slice(0, 19).replace("T", " ")} UTC`;

/** Fill details of the B / S marker under the pointer: side, fill price, quantity, UTC time and fee (5 rows, then a count). */
function MarkTooltip({ tip }: { tip: MarkCluster }) {
  const rows = tip.fills.slice().sort((a, b) => a.time - b.time);
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 min-w-[210px] border border-white/10 bg-[#16140f]/95 px-[10px] py-[8px] text-[11px] leading-[16px] text-white/70 shadow-lg"
      // Beside the marker; flips to the left half of the chart near the right edge
      style={{ top: Math.max(4, tip.y - 12), ...(tip.x > 260 ? { right: `calc(100% - ${tip.x - 12}px)` } : { left: tip.x + 12 }) }}
    >
      {rows.length > 1 && <p className="mb-[4px] text-white/50">{rows.length} fills on this candle</p>}
      {rows.slice(0, 5).map((f) => (
        <div key={f.id} className="border-t border-white/5 py-[3px] first:border-t-0">
          <p>
            <span className={f.side === "BUY" ? "text-trade-long" : "text-trade-short"}>{f.side === "BUY" ? "Buy" : "Sell"}</span> <span className="text-white">{f.size}</span> @{" "}
            <span className="text-white">${fmtPrice(f.price)}</span>
          </p>
          <p className="text-white/50">
            {utc(f.time)}
            {f.fee != null && <> · fee ${fmtNum(f.fee, f.fee < 1 ? 4 : 2)}</>}
          </p>
        </div>
      ))}
      {rows.length > 5 && <p className="text-white/50">+{rows.length - 5} more in Trade history</p>}
    </div>
  );
}

const EMOJIS = ["🚀", "🎯", "⚠️", "👍", "👎", "🔥", "💰", "📈", "📉", "❤️", "😀", "🤔"];

/** Shape for a tool from its placed points (the last point may be the pointer while placing). */
function shapeOf(t: DrawTool, pts: DrawPoint[], id: string): Drawing | null {
  const [a, b, c] = pts;
  if (a && t === "hline") return { id, type: "hline", a };
  if (!a || !b) return null;
  if (t === "trend" || t === "ray" || t === "measure" || t === "fib") return { id, type: t, a, b };
  if (t === "position") return { id, type: "position", a, b, ...(c ? { c } : {}) };
  if (t === "pattern") return { id, type: "pattern", pts: pts.slice(0, 5) };
  return null;
}

const TOOLS: { id: Exclude<DrawTool, "emoji">; label: string; icon: typeof Crosshair }[] = [
  { id: "cursor", label: "Crosshair", icon: Crosshair },
  { id: "trend", label: "Trend line", icon: Slash },
  { id: "ray", label: "Ray", icon: MoveUpRight },
  { id: "hline", label: "Horizontal line", icon: Minus },
  { id: "fib", label: "Fib retracement", icon: Rows4 },
  { id: "pattern", label: "XABCD pattern", icon: Waypoints },
  { id: "position", label: "Long / short position", icon: ArrowUpDown },
  { id: "measure", label: "Measure", icon: Ruler },
  { id: "brush", label: "Brush", icon: Brush },
  { id: "text", label: "Text", icon: Type },
];

/** Left drawing toolbar: pick a tool, then click the chart (two clicks for lines, three for a position, five for XABCD; drag for the brush). Esc cancels. */
function DrawToolbar({ tool, onTool, emoji, onEmoji, canUndo, onUndo, onClear }: { tool: DrawTool; onTool: (t: DrawTool) => void; emoji: string; onEmoji: (e: string) => void; canUndo: boolean; onUndo: () => void; onClear: () => void }) {
  const [palette, setPalette] = useState(false);
  const btn = "flex h-[28px] w-[30px] shrink-0 items-center justify-center text-white/60 hover:bg-white/[0.06] hover:text-white disabled:opacity-30 disabled:hover:bg-transparent";
  const on = "bg-gold-accent/15 text-gold-accent hover:text-gold-accent";
  return (
    <div role="toolbar" aria-label="Drawing tools" aria-orientation="vertical" className="absolute inset-y-0 left-0 z-10 flex w-[36px] flex-col items-center gap-[1px] overflow-y-auto border-r border-white/[0.06] pt-[4px] [scrollbar-width:none]">
      {TOOLS.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" title={label} aria-label={label} aria-pressed={tool === id} onClick={() => onTool(id)} className={cn(btn, tool === id && on)}>
          <Icon className="h-[16px] w-[16px]" strokeWidth={1.5} />
        </button>
      ))}
      <button type="button" title="Emoji" aria-label="Emoji" aria-pressed={tool === "emoji"} aria-expanded={palette} onClick={() => setPalette((v) => !v)} className={cn(btn, tool === "emoji" && on)}>
        <Smile className="h-[16px] w-[16px]" strokeWidth={1.5} />
      </button>
      {palette && (
        <div role="listbox" aria-label="Choose emoji" className="fixed z-20 ml-[38px] grid w-[132px] grid-cols-4 gap-[2px] border border-white/10 bg-[#16140f] p-[4px] shadow-lg" style={{ marginTop: -4 }}>
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              role="option"
              aria-selected={e === emoji}
              onClick={() => {
                onEmoji(e);
                setPalette(false);
              }}
              className={cn("h-[30px] text-[18px] hover:bg-white/[0.08]", e === emoji && "bg-gold-accent/15")}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <span aria-hidden className="my-[3px] h-px w-[20px] shrink-0 bg-white/10" />
      <button type="button" title="Undo last drawing" aria-label="Undo last drawing" disabled={!canUndo} onClick={onUndo} className={btn}>
        <Undo2 className="h-[16px] w-[16px]" strokeWidth={1.5} />
      </button>
      <button type="button" title="Remove all drawings" aria-label="Remove all drawings" disabled={!canUndo} onClick={onClear} className={btn}>
        <Trash2 className="h-[16px] w-[16px]" strokeWidth={1.5} />
      </button>
    </div>
  );
}
