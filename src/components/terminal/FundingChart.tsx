"use client";

import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { TRADE_COLORS, type Market } from "./data";
import { Countdown } from "./MarketBar";

const RANGES = ["24H", "1W", "1M"] as const;
type Range = (typeof RANGES)[number];
const CUM_COLOR = "#B9C2D9";

/** Hourly rates in percent (oldest first) from the backend's Hyperliquid funding history. */
function useFundingHistory(symbol: string, range: Range) {
  return useQuery({
    queryKey: ["terminal", "funding", symbol, range],
    queryFn: async () => {
      const res = await api<{ rates: { time: number; rate: string }[] }>(`/terminal/markets/${encodeURIComponent(symbol)}/funding?range=${range}`);
      return (res.rates ?? []).map((r) => ({ time: r.time, pct: Number(r.rate) * 100 })).filter((r) => Number.isFinite(r.pct));
    },
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
}

/** Symmetric axis bound around zero with a little headroom. */
const bound = (vals: number[]) => Math.max(1e-6, ...vals.map(Math.abs)) * 1.15;
const pct = (v: number, d = 4) => `${v.toFixed(d)}%`;
const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dayTime = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

/** Terminal "Funding" view: current rate, countdown, projected rates, and hourly + cumulative funding history. */
export function FundingChart({ market }: { market: Market }) {
  const [range, setRange] = useState<Range>("1W");
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId();
  const history = useFundingHistory(market.symbol, range);
  const rows = useMemo(() => history.data ?? [], [history.data]);
  const rate = market.fundingRate;

  const chart = useMemo(() => {
    if (rows.length < 2) return null;
    let s = 0;
    const cum = rows.map((r) => (s += r.pct));
    const hb = bound(rows.map((r) => r.pct));
    const cb = bound(cum);
    const n = rows.length;
    const x = (i: number) => (i / n) * 100;
    const yh = (v: number) => 50 - (v / hb) * 50;
    const yc = (v: number) => 50 - (v / cb) * 50;
    // Stepped hourly line, filled to zero; clipped into the positive (green) and negative (red) halves
    let line = `M0,${yh(rows[0].pct)}`;
    rows.forEach((r, i) => (line += ` L${x(i)},${yh(r.pct)} L${x(i + 1)},${yh(r.pct)}`));
    const area = `${line} L100,50 L0,50 Z`;
    const cumLine = cum.map((v, i) => `${i ? "L" : "M"}${x(i + 0.5)},${yc(v)}`).join(" ");
    const ticks = [-1, -0.5, 0, 0.5, 1];
    const days = Math.max(1, Math.round(n / 24));
    const every = Math.max(1, Math.ceil(days / 4)) * 24;
    const xTicks = range === "24H" ? [0, 6, 12, 18].filter((i) => i < n) : rows.map((_, i) => i).filter((i) => i > 0 && i % every === 0);
    return { cum, hb, cb, x, line, area, cumLine, ticks, xTicks, n };
  }, [rows, range]);

  const hi = chart && hover !== null ? Math.min(chart.n - 1, Math.max(0, Math.floor(hover * chart.n))) : null;

  return (
    <div className="flex h-full flex-col px-[16px] pb-[8px] pt-[10px] text-white">
      {/* Current rate, countdown, projections */}
      <div className="grid shrink-0 grid-cols-[1fr_1fr_1.6fr] gap-[16px] border-b border-white/[0.06] pb-[10px]">
        <div>
          <p className="text-[11px] text-white/50">Current hourly funding</p>
          <p className={cn("mt-[4px] text-[22px] leading-none", rate < 0 ? "text-trade-short" : "text-trade-long")}>{pct(rate)}</p>
          <p className="mt-[5px] text-[10px] text-white/40">{rate < 0 ? "Shorts pay longs" : "Longs pay shorts"}</p>
        </div>
        <div>
          <p className="text-[11px] text-white/50">Next funding</p>
          <p className="mt-[4px] text-[22px] leading-none tabular-nums">{market.nextFundingAt ? <Countdown to={market.nextFundingAt} /> : market.fundingCountdown}</p>
          <p className="mt-[5px] text-[10px] text-white/40">Every hour · UTC</p>
        </div>
        <div className="border-l border-white/[0.06] pl-[16px]">
          <div className="grid grid-cols-3 gap-[10px] text-[11px]">
            {(
              [
                ["Weekly", 24 * 7],
                ["Monthly", 24 * 30],
                ["Yearly", 24 * 365],
              ] as const
            ).map(([label, hours]) => (
              <div key={label}>
                <p className="text-white/50">{label}</p>
                <p className={cn("mt-[4px] text-[12px]", rate < 0 ? "text-trade-short" : "text-white")}>{pct(rate * hours, hours > 1000 ? 2 : 4)}</p>
              </div>
            ))}
          </div>
          <p className="mt-[6px] text-[10px] text-white/40">Projected at the current rate</p>
        </div>
      </div>

      {/* History */}
      <div className="flex shrink-0 items-center justify-between pt-[8px]">
        <p className="text-[12px]">Funding rate history</p>
        <div role="radiogroup" aria-label="Funding range" className="flex gap-[4px]">
          {RANGES.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={r === range} onClick={() => setRange(r)} className={cn("px-[8px] py-[3px] text-[11px]", r === range ? "bg-gold-accent/20 text-gold-accent" : "text-white/50 hover:text-white")}>
              {r}
            </button>
          ))}
        </div>
      </div>

      {!chart ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-[8px] text-[12px] text-white/50">
          {history.isPending ? (
            <span>Loading {market.symbol} funding history…</span>
          ) : history.isError ? (
            <>
              <span className="text-trade-short">Could not load funding history.</span>
              <button type="button" onClick={() => history.refetch()} className="bg-gold-accent/10 px-[12px] py-[5px] text-white hover:bg-gold-accent/20">
                {history.isFetching ? "Retrying…" : "Retry"}
              </button>
            </>
          ) : (
            <span>No funding history for {market.symbol} yet.</span>
          )}
        </div>
      ) : (
        <>
          <div className="grid min-h-0 flex-1 grid-cols-[58px_1fr_58px] pt-[10px]">
            <div aria-hidden className="relative">
              {chart.ticks.map((t) => (
                <span key={t} className="absolute right-[6px] -translate-y-1/2 text-[10px] leading-none text-white/40" style={{ top: `${50 - t * 50}%` }}>
                  {pct(t * chart.hb)}
                </span>
              ))}
            </div>
            <div className="flex min-h-0 flex-col">
              <div
                className="relative min-h-0 flex-1"
                onMouseMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setHover(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
                }}
                onMouseLeave={() => setHover(null)}
              >
                {chart.ticks.map((t) => (
                  <div key={t} aria-hidden className={cn("absolute inset-x-0 border-t", t === 0 ? "border-white/20" : "border-dashed border-white/[0.07]")} style={{ top: `${50 - t * 50}%` }} />
                ))}
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={`${market.symbol} hourly funding over ${range}, cumulative ${pct(chart.cum[chart.cum.length - 1])}`}>
                  <defs>
                    <clipPath id={`${gid}-p`}>
                      <rect x="0" y="0" width="100" height="50" />
                    </clipPath>
                    <clipPath id={`${gid}-n`}>
                      <rect x="0" y="50" width="100" height="50" />
                    </clipPath>
                  </defs>
                  <g clipPath={`url(#${gid}-p)`}>
                    <path d={chart.area} fill={TRADE_COLORS.long} fillOpacity={0.15} />
                    <path d={chart.line} fill="none" stroke={TRADE_COLORS.long} strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
                  </g>
                  <g clipPath={`url(#${gid}-n)`}>
                    <path d={chart.area} fill={TRADE_COLORS.short} fillOpacity={0.15} />
                    <path d={chart.line} fill="none" stroke={TRADE_COLORS.short} strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
                  </g>
                  <path d={chart.cumLine} fill="none" stroke={CUM_COLOR} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
                  {hi !== null && <line x1={chart.x(hi + 0.5)} x2={chart.x(hi + 0.5)} y1={0} y2={100} stroke="white" strokeOpacity={0.35} vectorEffect="non-scaling-stroke" />}
                </svg>
                {hi !== null && (
                  <div
                    className="pointer-events-none absolute top-[2px] whitespace-nowrap bg-[#16140f]/95 px-[8px] py-[5px] text-[11px] leading-[1.45] shadow"
                    style={hover! > 0.6 ? { right: `${(1 - hover!) * 100 + 1}%` } : { left: `${hover! * 100 + 1}%` }}
                  >
                    <span className="block text-white/60">{dayTime(rows[hi].time)}</span>
                    <span className="block" style={{ color: rows[hi].pct < 0 ? TRADE_COLORS.short : TRADE_COLORS.long }}>
                      Hourly {pct(rows[hi].pct)}
                    </span>
                    <span className="block" style={{ color: CUM_COLOR }}>
                      Cumulative {pct(chart.cum[hi])}
                    </span>
                  </div>
                )}
              </div>
              <div aria-hidden className="relative mt-[6px] h-[12px]">
                {chart.xTicks.map((i) => (
                  <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap text-[10px] leading-none text-white/40" style={{ left: `${chart.x(i)}%` }}>
                    {range === "24H" ? new Date(rows[i].time).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false }) : day(rows[i].time)}
                  </span>
                ))}
              </div>
            </div>
            <div aria-hidden className="relative">
              {chart.ticks.map((t) => (
                <span key={t} className="absolute left-[6px] -translate-y-1/2 text-[10px] leading-none text-white/40" style={{ top: `${50 - t * 50}%` }}>
                  {pct(t * chart.cb, 3)}
                </span>
              ))}
            </div>
          </div>
          <div className="flex shrink-0 items-center justify-center gap-[16px] pt-[6px] text-[10px] text-white/60">
            <span className="flex items-center gap-[5px]">
              <span aria-hidden className="h-[8px] w-[8px]" style={{ background: TRADE_COLORS.long }} /> Hourly funding
            </span>
            <span className="flex items-center gap-[5px]">
              <span aria-hidden className="h-[8px] w-[8px]" style={{ background: CUM_COLOR }} /> Cumulative funding
            </span>
          </div>
        </>
      )}
    </div>
  );
}
