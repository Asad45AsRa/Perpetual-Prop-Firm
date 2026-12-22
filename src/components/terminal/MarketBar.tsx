"use client";

import { useEffect, useState } from "react";
import { ChevronDown, PanelRightClose, PanelRightOpen } from "lucide-react";
import { fmtPrice, type Market } from "./data";
import { Divider, MarketIcon, Stat } from "./ui";

/** mm:ss until the next funding, ticking every second. */
export function Countdown({ to }: { to: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((to - now) / 1000));
  return (
    <>
      {String(Math.floor(s / 60)).padStart(2, "0")}:{String(s % 60).padStart(2, "0")}
    </>
  );
}

/** Figma market strip: market picker, mark / oracle price, volume, open interest, funding + countdown, order-book toggle. */
const FEED_STYLE: Record<string, string> = { LIVE: "text-trade-long", DELAYED: "text-gold-accent", PAUSED: "text-trade-short" };

export function MarketBar({ market, onPickMarket, bookOpen, onToggleBook, feedStatus }: { market: Market; onPickMarket: () => void; bookOpen: boolean; onToggleBook: () => void; feedStatus?: string }) {
  return (
    <div className="flex h-[72px] items-center gap-[17px] bg-gold-accent/[0.09] pl-[11px] pr-[14px]">
      <button type="button" onClick={onPickMarket} aria-haspopup="dialog" className="flex h-[50px] w-[163px] shrink-0 items-center gap-[7px] bg-[rgba(183,156,96,0.1)] px-[11px] text-left hover:bg-[rgba(183,156,96,0.16)]">
        <MarketIcon symbol={market.symbol} icon={market.icon} fallbacks={market.logoFallbacks} size={29} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-[6px] text-[14px] leading-none text-white">
            <span className="truncate" title={market.symbol}>{market.symbol}</span>
            <span className="shrink-0 bg-white/[0.06] px-[3px] py-[1.5px] text-[10px] leading-none">{market.maxLeverage}×</span>
          </span>
          <span className="mt-[6px] block truncate text-[12px] leading-none text-white/50">{market.name}</span>
        </span>
        <ChevronDown aria-hidden className="h-[14px] w-[14px] shrink-0 text-white" />
      </button>

      <div className="flex min-w-0 flex-1 items-center gap-[14px] overflow-x-auto [scrollbar-width:none]">
        <Stat big label="Mark price" value={`$${fmtPrice(market.markPrice)}`} />
        <Divider />
        <Stat big label="Oracle price" value={`$${fmtPrice(market.oraclePrice)}`} />
        <Divider />
        <Stat big label="24h Volume" value={market.volume24h} />
        <Divider />
        <Stat big label="Open interest" value={market.openInterest} />
        <Divider />
        <Stat
          big
          label="Funding / countdown"
          value={
            <>
              <span className={market.fundingRate < 0 ? "text-trade-short" : "text-trade-long"}>
                {market.fundingRate > 0 ? "+" : ""}
                {market.fundingRate.toFixed(4)}%
              </span>
              <span className="ml-[14px] text-white/50">{market.nextFundingAt ? <Countdown to={market.nextFundingAt} /> : market.fundingCountdown}</span>
            </>
          }
        />
      </div>

      {feedStatus && (
        <span title="Connected: fresh prices. DELAYED: mark older than 2 s. PAUSED: prices stale, trading blocked." className={`hidden shrink-0 text-[12px] leading-none md:block ${FEED_STYLE[feedStatus] ?? "text-white/50"}`}>
          ● {feedStatus === "LIVE" ? "Connected" : feedStatus.charAt(0) + feedStatus.slice(1).toLowerCase()}
        </span>
      )}

      <button
        type="button"
        onClick={onToggleBook}
        aria-label={bookOpen ? "Hide order book" : "Show order book"}
        aria-pressed={bookOpen}
        className="hidden shrink-0 text-white/70 hover:text-white xl:block"
      >
        {bookOpen ? <PanelRightClose className="h-[22px] w-[22px]" strokeWidth={1.5} /> : <PanelRightOpen className="h-[22px] w-[22px]" strokeWidth={1.5} />}
      </button>
    </div>
  );
}