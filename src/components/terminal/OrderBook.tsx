"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { BOOK_GROUPS, asks, bids, fmtNum, fmtPrice, midPrice, priceScale, recentTrades, spreadPct, type BookLevel, type Market } from "./data";
import { PanelTabs, Segmented } from "./ui";

const TABS = ["Order Book", "Trades"] as const;
type Unit = "base" | "USD";

const GRID = "grid grid-cols-[1fr_1fr_1fr] items-center";

/** Groups a price to the selected tick (Exact keeps the raw price). */
const grouped = (price: number, group: (typeof BOOK_GROUPS)[number]) => {
  if (group === "Exact") return fmtPrice(price);
  const tick = Number(group);
  return fmtNum(Math.round(price / tick) * tick, 0);
};

function Row({ level, side, max, group, unit, k }: { level: BookLevel; side: "ask" | "bid"; max: number; group: (typeof BOOK_GROUPS)[number]; unit: Unit; k: number }) {
  const price = level.price * k;
  const size = unit === "base" ? fmtNum(level.size, 3) : fmtNum(level.size * price, 0);
  const total = unit === "base" ? fmtNum(level.total, 3) : fmtNum(level.total * price, 0);
  return (
    <li className={cn(GRID, "relative h-[21px] px-[16px] text-[12px] leading-none")}>
      {/* Depth bar: share of the deepest cumulative total on screen */}
      <span
        aria-hidden
        className={cn("absolute inset-y-0 left-[16px]", side === "ask" ? "bg-[rgba(255,70,70,0.14)]" : "bg-[rgba(81,255,171,0.12)]")}
        style={{ width: `calc((100% - 32px) * ${level.total / max})` }}
      />
      <span className={cn("relative pl-[6px]", side === "ask" ? "text-trade-short" : "text-trade-long")}>{grouped(price, group)}</span>
      <span className="relative text-center text-white">{size}</span>
      <span className="relative text-right text-white">{total}</span>
    </li>
  );
}

/** Figma order book: grouping + unit toggles, 7 asks, spread, 7 bids, buy / sell pressure bar. Trades tab lists recent fills. */
export function OrderBook({ market }: { market: Market }) {
  const k = priceScale(market);
  const units = [market.symbol, "USD"];
  const [tab, setTab] = useState<(typeof TABS)[number]>("Order Book");
  const [group, setGroup] = useState<(typeof BOOK_GROUPS)[number]>("Exact");
  const [unit, setUnit] = useState<Unit>("base");

  const max = Math.max(asks[0].total, bids[bids.length - 1].total);
  const bidTotal = bids[bids.length - 1].total;
  const buyPct = Math.round((bidTotal / (bidTotal + asks[0].total)) * 100);

  return (
    <section aria-label="Order book" className="flex flex-col bg-gold-accent/[0.09]">
      <PanelTabs tabs={TABS} value={tab} onChange={setTab} label="Order book view" />

      {tab === "Order Book" ? (
        <>
          <div className="flex items-center justify-between gap-[6px] px-[14px] pt-[15px]">
            <Segmented options={BOOK_GROUPS} value={group} onChange={setGroup} label="Price grouping" className="gap-[2px] p-[5px]" itemClassName="px-[7px]" />
            <Segmented options={units} value={unit === "base" ? market.symbol : "USD"} onChange={(u) => setUnit(u === "USD" ? "USD" : "base")} label="Size unit" className="gap-[2px] p-[5px]" itemClassName="px-[7px]" />
          </div>

          <div className={cn(GRID, "mt-[14px] px-[16px] text-[10px] leading-none text-white/50")}>
            <span>Price</span>
            <span className="text-center">Size ({unit === "base" ? market.symbol : "USD"})</span>
            <span className="text-right">Total ({unit === "base" ? market.symbol : "USD"})</span>
          </div>

          <ul aria-label="Asks" className="mt-[11px] flex flex-col gap-[2.6px]">
            {asks.map((l) => (
              <Row key={`a${l.price}`} level={l} side="ask" max={max} group={group} unit={unit} k={k} />
            ))}
          </ul>

          <div className="flex items-center justify-between px-[16px] py-[12px]">
            <span className="text-[16px] leading-none text-white">{fmtPrice(midPrice * k)}</span>
            <span className="text-[10px] leading-none text-white/50">Spread {spreadPct.toFixed(3)}%</span>
          </div>

          <ul aria-label="Bids" className="flex flex-col gap-[2.6px]">
            {bids.map((l) => (
              <Row key={`b${l.price}`} level={l} side="bid" max={max} group={group} unit={unit} k={k} />
            ))}
          </ul>

          <div className="flex items-center gap-[8px] px-[16px] pb-[16px] pt-[13px] text-[10px] leading-none">
            <span className="text-trade-long">B {buyPct}%</span>
            <span aria-hidden className="flex h-[2px] flex-1">
              <span className="bg-trade-long" style={{ width: `${buyPct}%` }} />
              <span className="flex-1 bg-trade-short" />
            </span>
            <span className="text-trade-short">{100 - buyPct}% S</span>
          </div>
        </>
      ) : (
        <>
          <div className={cn(GRID, "px-[16px] pt-[18px] text-[10px] leading-none text-white/50")}>
            <span>Price (USD)</span>
            <span>Size ({market.symbol})</span>
            <span className="text-right">Time</span>
          </div>
          <ul aria-label="Recent trades" className="mt-[12px] flex flex-col gap-[7px] pb-[16px]">
            {recentTrades.map((t, i) => (
              <li key={i} className={cn(GRID, "px-[16px] text-[12px] leading-none")}>
                <span className={t.side === "buy" ? "text-trade-long" : "text-trade-short"}>{fmtPrice(t.price * k)}</span>
                <span className="text-white">{fmtNum(t.size, 4)}</span>
                <span className="text-right text-white">{t.time}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
