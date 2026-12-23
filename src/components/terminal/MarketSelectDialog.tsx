"use client";

import { useMemo, useState } from "react";
import { Search, Star, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MARKET_CATEGORIES, fmtPrice, type Market } from "./data";
import { Dialog, MarketIcon } from "./ui";

type Filter = (typeof MARKET_CATEGORIES)[number] | "Favorites";
const ROW = "grid grid-cols-[44px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)] items-center";

/** Figma "Market Select Options": search, category chips, favourites, market table. */
export function MarketSelectDialog({
  open,
  onClose,
  markets,
  current,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  /** Markets with live prices applied where the backend has them. */
  markets: Market[];
  current: Market;
  onSelect: (m: Market) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  // shortcut: favourites live in component state; persist per user once the API has a watchlist.
  const [favs, setFavs] = useState<Set<string>>(() => new Set(["BTC"]));

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return markets.filter(
      (m) =>
        (filter === "All" || (filter === "Favorites" ? favs.has(m.symbol) : m.category === filter)) &&
        (!q || m.symbol.toLowerCase().includes(q) || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)),
    );
  }, [markets, query, filter, favs]);

  const toggleFav = (s: string) =>
    setFavs((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  return (
    <Dialog open={open} onClose={onClose} label="Select market" className="max-w-[676px]">
      <div className="relative px-[17px] pt-[19px]">
        <p className="text-[12px] text-white/50">{markets.length} Markets</p>
        <h2 className="mt-[6px] text-[20px] leading-none">Explore markets to trade.</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-[20px] top-[19px] flex h-[28px] w-[28px] items-center justify-center border-[0.47px] border-gold-accent/15 bg-gold-accent/20 text-white/80 hover:text-white"
        >
          <X className="h-[14px] w-[14px]" />
        </button>

        <label className="mt-[22px] flex h-[38px] items-center gap-[6px] bg-gold-accent/[0.06] px-[10px]">
          <Search aria-hidden className="h-[16px] w-[16px] text-white/50" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol or name"
            aria-label="Search markets"
            className="min-w-0 flex-1 bg-transparent text-[12px] text-white outline-none placeholder:text-white/30"
          />
        </label>

        <div role="tablist" aria-label="Market category" className="mt-[14px] flex gap-[8px] overflow-x-auto pb-[13px] [scrollbar-width:none]">
          {([...MARKET_CATEGORIES, "Favorites"] as Filter[]).map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={c === filter}
              onClick={() => setFilter(c)}
              className={cn(
                "flex h-[35px] shrink-0 items-center gap-[5px] px-[20px] text-[12px] transition-colors",
                c === filter ? "bg-gold-accent text-ink" : "bg-gold-accent/15 text-white/50 hover:text-white/80",
              )}
            >
              {c === "Favorites" && <Star aria-hidden className="h-[13px] w-[13px]" />}
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className={cn(ROW, "h-[34px] bg-[rgba(15,15,15,0.5)] pr-[24px] text-[12px] uppercase leading-[1.3] text-white/30")}>
        <span />
        <span>Market</span>
        <span>Price</span>
        <span className="text-right">24h Change</span>
        <span className="text-right">Volume</span>
      </div>

      <ul className="max-h-[343px] overflow-y-auto [scrollbar-color:rgb(var(--accent)/0.5)_transparent] [scrollbar-width:thin]">
        {list.map((m) => (
          <li key={m.symbol} className={cn(ROW, "h-[57px] border-b-[0.7px] border-white/[0.06] pr-[24px] text-[12px] leading-[1.3]", m.symbol === current.symbol && "bg-gold-accent/[0.08]")}>
            <button type="button" onClick={() => toggleFav(m.symbol)} aria-label={favs.has(m.symbol) ? `Remove ${m.symbol} from favorites` : `Add ${m.symbol} to favorites`} aria-pressed={favs.has(m.symbol)} className="flex justify-center text-white/60 hover:text-white">
              <Star className={cn("h-[15px] w-[15px]", favs.has(m.symbol) && "fill-gold-accent text-gold-accent")} />
            </button>
            <button
              type="button"
              onClick={() => {
                onSelect(m);
                onClose();
              }}
              className="col-span-4 grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)] items-center text-left hover:opacity-80"
            >
              <span className="flex min-w-0 items-center">
                <MarketIcon symbol={m.symbol} icon={m.icon} fallbacks={m.logoFallbacks} size={29} />
                <span className="ml-[6px] min-w-0">
                  <span className="flex items-center gap-[4px] text-[14px] leading-none text-white">
                    {m.symbol}
                    <span className="bg-white/[0.06] px-[3px] py-[1.5px] text-[10px] leading-none">{m.maxLeverage}×</span>
                  </span>
                  <span className="mt-[5px] block truncate text-[12px] leading-none text-white/50">{m.name}</span>
                </span>
              </span>
              <span className="text-white">{fmtPrice(m.markPrice)}</span>
              <span className={cn("text-right", m.change24h >= 0 ? "text-trade-long" : "text-trade-short")}>
                {m.change24h >= 0 ? "+" : ""}
                {m.change24h.toFixed(2)}%
              </span>
              <span className="text-right text-white">{m.volume24h}</span>
            </button>
          </li>
        ))}
        {list.length === 0 && (
          <li className="px-[17px] py-[40px] text-center text-[12px] text-white/50">{query ? `No markets match “${query}”.` : "No markets in this category yet."}</li>
        )}
      </ul>
    </Dialog>
  );
}