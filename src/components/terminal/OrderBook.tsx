"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum, fmtPrice, shortSym, type Market } from "./data";
import { useBookAndTrades, type LiveLevel } from "./marketData";
import { PanelTabs, Segmented } from "./ui";
import { useTradingPrefs } from "./TradingPrefs";

const TABS = ["Order Book", "Trades"] as const;

/** Price grouping as a small popup: the current step on the button, the steps in a list under it. */
function GroupPicker({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Price grouping: ${value}`}
        onClick={() => setOpen((v) => !v)}
        className="flex h-[32px] min-w-[78px] items-center justify-between gap-[6px] bg-gold-accent/10 px-[10px] text-[12px] text-white hover:bg-gold-accent/15"
      >
        {value}
        <ChevronDown aria-hidden className={cn("h-[12px] w-[12px] text-white/60 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <div aria-hidden className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <ul role="listbox" aria-label="Price grouping" onKeyDown={(e) => e.key === "Escape" && setOpen(false)} className="absolute left-0 top-[36px] z-30 min-w-full border border-gold-accent/20 bg-[#1f1c16] py-[4px] shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
            {options.map((o) => (
              <li key={o}>
                <button
                  type="button"
                  role="option"
                  aria-selected={o === value}
                  autoFocus={o === value}
                  onClick={() => {
                    onChange(o);
                    setOpen(false);
                  }}
                  className={cn("w-full px-[12px] py-[7px] text-left text-[12px] hover:bg-gold-accent/10", o === value ? "text-gold-accent" : "text-white/80")}
                >
                  {o}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
const DEPTH = 7;
type Unit = "base" | "USD";
type Row = { price: number; size: number; total: number };

const GRID = "grid grid-cols-[1fr_1fr_1fr] items-center";

/** Best-first levels -> rows with running totals (total grows away from the spread). */
function withTotals(levels: LiveLevel[]): Row[] {
  let total = 0;
  return levels.slice(0, DEPTH).map((l) => ({ ...l, total: (total += l.size) }));
}

function BookRow({ row, side, max, unit, onPick, animate }: { row: Row; side: "ask" | "bid"; max: number; unit: Unit; onPick?: (price: number, size: number) => void; animate: boolean }) {
  const size = unit === "base" ? fmtNum(row.size, 3) : fmtNum(row.size * row.price, 0);
  const total = unit === "base" ? fmtNum(row.total, 3) : fmtNum(row.total * row.price, 0);
  return (
    <li
      // Click / Enter: use this level's price as the order form's limit price
      role={onPick ? "button" : undefined}
      tabIndex={onPick ? 0 : undefined}
      title={onPick ? `Set limit price ${fmtPrice(row.price)}` : undefined}
      onClick={onPick ? () => onPick(row.price, row.size) : undefined}
      onKeyDown={onPick ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(row.price, row.size)) : undefined}
      className={cn(GRID, "relative h-[21px] px-[16px] text-[12px] leading-none", onPick && "cursor-pointer outline-none hover:bg-white/[0.06] focus-visible:bg-white/[0.08]")}
    >
      {/* Depth bar: share of the deepest cumulative total on screen */}
      <span
        aria-hidden
        className={cn("absolute inset-y-0 left-[16px]", animate && "transition-[width] duration-300 ease-out", side === "ask" ? "bg-[rgba(255,70,70,0.14)]" : "bg-[rgba(81,255,171,0.12)]")}
        style={{ width: `calc((100% - 32px) * ${max ? row.total / max : 0})` }}
      />
      <span className={cn("relative pl-[6px]", side === "ask" ? "text-trade-short" : "text-trade-long")}>{fmtPrice(row.price)}</span>
      <span className="relative text-center text-white">{size}</span>
      <span className="relative text-right text-white">{total}</span>
    </li>
  );
}

const timeOf = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour12: false });

/**
 * Figma order book: grouping + unit toggles, 7 asks, spread, 7 bids, buy / sell pressure bar; Trades tab lists recent fills.
 * Everything comes from the backend (REST snapshot + WS "book" / "trades"). No sample data: while the backend has
 * nothing yet the panel says "Loading", it never draws made-up levels.
 */
export function OrderBook({ market, onPickPrice }: { market: Market; onPickPrice?: (price: number, size: number) => void }) {
  const [prefs] = useTradingPrefs();
  const base = shortSym(market.symbol);
  const units = [base, "USD"];
  // Grouping steps are defined by the backend per market (they arrive with the markets list).
  const groups = ["Exact", ...(market.bookGroups ?? [])];
  const [tab, setTab] = useState<(typeof TABS)[number]>("Order Book");
  const [group, setGroup] = useState("Exact");
  const [unit, setUnit] = useState<Unit>("base");
  const { book, trades } = useBookAndTrades(market.symbol, group === "Exact" ? "" : group, DEPTH);

  const live = !!book && book.bids.length > 0 && book.asks.length > 0;
  // Asks are shown highest first (best ask sits right above the spread); bids best first.
  const askRows = live ? withTotals(book.asks).reverse() : [];
  const bidRows = live ? withTotals(book.bids) : [];

  const bestAsk = askRows[askRows.length - 1]?.price ?? 0;
  const bestBid = bidRows[0]?.price ?? 0;
  const mid = live ? (bestAsk + bestBid) / 2 : 0;
  const spread = live && mid ? ((bestAsk - bestBid) / mid) * 100 : 0;
  const askTotal = askRows[0]?.total ?? 0;
  const bidTotal = bidRows[bidRows.length - 1]?.total ?? 0;
  const max = Math.max(askTotal, bidTotal);
  const buyPct = askTotal + bidTotal ? Math.round((bidTotal / (askTotal + bidTotal)) * 100) : 50;

  const tradeRows = trades.map((t) => ({ key: t.tid, price: t.price, size: t.size, time: timeOf(t.time), side: t.side }));

  return (
    <section aria-label="Order book" className="flex flex-col bg-gold-accent/[0.09]">
      <PanelTabs tabs={TABS} value={tab} onChange={setTab} label="Order book view" />

      {tab === "Order Book" ? (
        <>
          <div className="flex items-center justify-between gap-[6px] px-[14px] pt-[15px]">
            <GroupPicker options={groups} value={group} onChange={setGroup} />
            <Segmented options={units} value={unit === "base" ? base : "USD"} onChange={(u) => setUnit(u === "USD" ? "USD" : "base")} label="Size unit" className="gap-[2px] p-[5px]" itemClassName="px-[7px]" />
          </div>

          <div className={cn(GRID, "mt-[14px] px-[16px] text-[10px] leading-none text-white/50")}>
            <span>Price</span>
            <span className="text-center">Size ({unit === "base" ? base : "USD"})</span>
            <span className="text-right">Total ({unit === "base" ? base : "USD"})</span>
          </div>

          {!live && <p className="px-[16px] py-[60px] text-center text-[12px] text-white/40">Loading order book from the backend…</p>}

          <ul aria-label="Asks" className="mt-[11px] flex flex-col gap-[2.6px]">
            {askRows.map((r) => (
              <BookRow key={`a${r.price}`} row={r} side="ask" max={max} unit={unit} onPick={onPickPrice} animate={prefs.animateBook} />
            ))}
          </ul>

          <div className="flex items-center justify-between px-[16px] py-[12px]">
            <span className="text-[16px] leading-none text-white">{live ? fmtPrice(mid) : "—"}</span>
            <span className="text-[10px] leading-none text-white/50">Spread {live ? `${spread.toFixed(3)}%` : "—"}</span>
          </div>

          <ul aria-label="Bids" className="flex flex-col gap-[2.6px]">
            {bidRows.map((r) => (
              <BookRow key={`b${r.price}`} row={r} side="bid" max={max} unit={unit} onPick={onPickPrice} animate={prefs.animateBook} />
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
            <span>Size ({base})</span>
            <span className="text-right">Time</span>
          </div>
          {tradeRows.length === 0 && <p className="px-[16px] py-[40px] text-center text-[12px] text-white/40">Waiting for trades from the backend…</p>}
          <ul aria-label="Recent trades" className="mt-[12px] flex flex-col gap-[7px] pb-[16px]">
            {tradeRows.slice(0, 23).map((t) => (
              <li key={t.key} className={cn(GRID, "px-[16px] text-[12px] leading-none")}>
                <span className={t.side === "buy" ? "text-trade-long" : "text-trade-short"}>{fmtPrice(t.price)}</span>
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
