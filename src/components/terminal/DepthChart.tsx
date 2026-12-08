"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { TRADE_COLORS, fmtNum, fmtPrice, type Market } from "./data";
import { useBookAndTrades } from "./marketData";

const BUCKETS = 20;
type Level = { price: number; total: number };

/** Round axis step (1, 2, 2.5 or 5 times a power of ten) giving about four intervals. */
function niceStep(max: number) {
  const raw = Math.max(max, 1e-9) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= raw) ?? mag * 10;
}
/** 10000 -> "10K", 2500 -> "2.5K", 12.5 -> "12.5", 0.25 -> "0.25". */
const compact = (v: number) =>
  v >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(2)}K` : `${+v.toFixed(v >= 10 ? 1 : 3)}`;

/**
 * Market depth (layout after the client's reference): cumulative bids (left of the mid) and asks (right) as stepped areas over
 * the 20 widest price buckets the backend offers, a dashed mid line, value axis in BTC or USD, hover readout, and totals underneath.
 */
export function DepthChart({ market }: { market: Market }) {
  // Exact price levels: coarser groups merge the backend's top-of-book into only a few steps
  const { book } = useBookAndTrades(market.symbol, "", BUCKETS);
  const [unit, setUnit] = useState<"base" | "USD">("base");
  const [hoverX, setHoverX] = useState<number | null>(null);
  const gid = useId();

  const header = (
    <div className="flex items-center justify-between px-[16px] pt-[12px]">
      <p className="flex items-baseline gap-[10px] text-[14px] text-white">
        Market depth <span className="text-[11px] text-white/50">{BUCKETS} price buckets</span>
      </p>
      <span className="relative inline-flex items-center">
        <select
          aria-label="Depth unit"
          value={unit}
          onChange={(e) => setUnit(e.target.value as "base" | "USD")}
          className="h-[26px] cursor-pointer appearance-none bg-transparent pl-[6px] pr-[18px] text-[12px] text-white/70 outline-none [&>option]:bg-[#1f1c16]"
        >
          <option value="base">{market.symbol}</option>
          <option value="USD">USD</option>
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-[2px] h-[12px] w-[12px] text-white/50" />
      </span>
    </div>
  );

  if (!book || book.bids.length === 0 || book.asks.length === 0) {
    return (
      <div className="flex h-full flex-col">
        {header}
        <div className="flex flex-1 items-center justify-center text-[12px] text-white/40">Loading depth from the backend…</div>
      </div>
    );
  }

  const amount = (l: { price: number; size: number }) => (unit === "base" ? l.size : l.size * l.price);
  const cum = (rows: { price: number; size: number }[]): Level[] => {
    let t = 0;
    return rows.map((l) => ({ price: l.price, total: (t += amount(l)) }));
  };
  const bids = cum(book.bids); // best (highest) first
  const asks = cum(book.asks); // best (lowest) first
  const bestBid = bids[0].price;
  const bestAsk = asks[0].price;
  const mid = (bestBid + bestAsk) / 2;
  // Symmetric price window around the mid so both sides read on the same scale
  const half = Math.max(mid - bids[bids.length - 1].price, asks[asks.length - 1].price - mid) || mid * 0.001;
  const lo = mid - half;
  const hi = mid + half;
  const bidTotal = bids[bids.length - 1].total;
  const askTotal = asks[asks.length - 1].total;
  const step = niceStep(Math.max(bidTotal, askTotal));
  const top = Math.ceil(Math.max(bidTotal, askTotal) / step) * step || step;
  const yTicks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => top - i * step);

  const x = (p: number) => ((p - lo) / (hi - lo)) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  // Bids, left to right: deepest total at the window edge, stepping down at each bucket to the best bid
  const asc = [...bids].reverse();
  const bidLine = `M0,${y(asc[0].total)} ` + asc.map((l, i) => `H${x(l.price)} V${y(asc[i + 1]?.total ?? 0)}`).join(" ");
  const bidArea = `${bidLine} H0 Z`;
  // Asks, left to right: up at the best ask, stepping up at each bucket, flat to the window edge
  const askLine = `M${x(bestAsk)},100 ` + asks.map((l, i) => `V${y(l.total)} H${x(asks[i + 1]?.price ?? hi)}`).join(" ");
  const askArea = `${askLine} V100 Z`;

  const xTicks = [0.1, 0.35, 0.65, 0.9].map((f) => lo + (hi - lo) * f);
  const fmtTotal = (v: number) => (unit === "base" ? `${compact(v)} ${market.symbol}` : `$${compact(v)}`);

  // Hover readout: the cumulative amount on the side under the pointer
  const hoverPrice = hoverX !== null ? lo + (hi - lo) * hoverX : null;
  const hoverInfo =
    hoverPrice === null
      ? null
      : hoverPrice <= mid
        ? { side: "Bids", color: TRADE_COLORS.long, total: bids.filter((l) => l.price >= hoverPrice).at(-1)?.total ?? 0 }
        : { side: "Asks", color: TRADE_COLORS.short, total: asks.filter((l) => l.price <= hoverPrice).at(-1)?.total ?? 0 };

  return (
    <div className="flex h-full flex-col">
      {header}
      <div className="grid min-h-0 flex-1 grid-cols-[44px_1fr] px-[12px] pb-[4px] pt-[18px]">
        {/* Value axis */}
        <div aria-hidden className="relative">
          {yTicks.map((t) => (
            <span key={t} className="absolute right-[8px] -translate-y-1/2 text-[10px] leading-none text-white/40" style={{ top: `${y(t)}%` }}>
              {compact(t)}
            </span>
          ))}
        </div>
        <div className="flex min-h-0 flex-col">
          <div
            className="relative min-h-0 flex-1"
            onMouseMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setHoverX(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
            }}
            onMouseLeave={() => setHoverX(null)}
          >
            {yTicks.map((t) => (
              <div key={t} aria-hidden className="absolute inset-x-0 border-t border-dashed border-white/[0.07]" style={{ top: `${y(t)}%` }} />
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={`Order book depth: bids ${fmtTotal(bidTotal)}, asks ${fmtTotal(askTotal)} around ${fmtPrice(mid)}`}>
              <defs>
                <linearGradient id={`${gid}-b`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={TRADE_COLORS.long} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={TRADE_COLORS.long} stopOpacity="0.03" />
                </linearGradient>
                <linearGradient id={`${gid}-a`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={TRADE_COLORS.short} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={TRADE_COLORS.short} stopOpacity="0.03" />
                </linearGradient>
              </defs>
              <path d={bidArea} fill={`url(#${gid}-b)`} />
              <path d={askArea} fill={`url(#${gid}-a)`} />
              <path d={bidLine} fill="none" stroke={TRADE_COLORS.long} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="miter" />
              <path d={askLine} fill="none" stroke={TRADE_COLORS.short} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="miter" />
              <line x1={x(mid)} x2={x(mid)} y1={0} y2={100} stroke="white" strokeOpacity={0.25} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
              {hoverX !== null && <line x1={hoverX * 100} x2={hoverX * 100} y1={0} y2={100} stroke="white" strokeOpacity={0.35} vectorEffect="non-scaling-stroke" />}
            </svg>
            {hoverInfo && hoverPrice !== null && (
              <div
                className="pointer-events-none absolute top-[4px] whitespace-nowrap bg-[#16140f]/95 px-[8px] py-[5px] text-[11px] leading-[1.4] text-white shadow"
                style={hoverX! > 0.6 ? { right: `${(1 - hoverX!) * 100 + 1}%` } : { left: `${hoverX! * 100 + 1}%` }}
              >
                <span className="block text-white/60">Price {fmtPrice(hoverPrice)}</span>
                <span className="block" style={{ color: hoverInfo.color }}>
                  {hoverInfo.side} total {fmtTotal(hoverInfo.total)}
                </span>
              </div>
            )}
          </div>
          {/* Price axis */}
          <div aria-hidden className="relative mt-[8px] h-[12px]">
            {xTicks.map((p) => (
              <span key={p} className="absolute -translate-x-1/2 text-[10px] leading-none text-white/40" style={{ left: `${x(p)}%` }}>
                {fmtNum(p, p < 10 ? 4 : 2)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-white/[0.06] px-[16px] py-[9px] text-[12px]">
        <span className="text-trade-long">Bids {fmtTotal(bidTotal)}</span>
        <span className="text-[#6F8BFF]">Mid {fmtPrice(mid)}</span>
        <span className="text-trade-short">Asks {fmtTotal(askTotal)}</span>
      </div>
    </div>
  );
}
