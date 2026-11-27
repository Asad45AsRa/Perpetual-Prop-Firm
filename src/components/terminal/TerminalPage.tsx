"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { TraderSidebar } from "@/components/trader-dashboard/TraderSidebar";
import { AccountBar } from "./AccountBar";
import { DEFAULT_ACCOUNT_ID, MARKETS, baseMarket, terminalAccounts } from "./data";
import { MarketBar } from "./MarketBar";
import { useMarketPrices, withLive } from "./marketData";
import { MarketSelectDialog } from "./MarketSelectDialog";
import { OrderBook } from "./OrderBook";
import { OrderForm } from "./OrderForm";
import { PositionsPanel } from "./PositionsPanel";
import { PriceChart } from "./PriceChart";
import { TerminalRail } from "./TerminalRail";

/**
 * Figma "Terminal Design" (1440 frame): icon rail + account bar, then
 * [market bar + chart | order book | order form] with positions under the first two columns.
 * Below xl the columns stack (chart, order form, book, tables); below lg the rail becomes the trader drawer.
 */
export function TerminalPage() {
  const [accountId, setAccountId] = useState(DEFAULT_ACCOUNT_ID);
  const [bookOpen, setBookOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [symbol, setSymbol] = useState(MARKETS[0].symbol);
  const [marketOpen, setMarketOpen] = useState(false);
  const account = terminalAccounts.find((a) => a.id === accountId) ?? terminalAccounts[0];
  // Live prices for every backend market (BTC, ETH today); the rest keep their sample numbers.
  const ticks = useMarketPrices();
  // Only markets the backend serves; BTC fallback while the feed loads or if the backend is down.
  const symbols = Object.keys(ticks).sort();
  const markets = (symbols.length ? symbols : [MARKETS[0].symbol]).map((s) => withLive(baseMarket(s, ticks[s]?.marketType), ticks[s]));
  const market = markets.find((m) => m.symbol === symbol) ?? markets[0];

  return (
    <div className="flex min-h-screen bg-ink">
      <TerminalRail />
      <div className="lg:hidden">
        <TraderSidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      </div>

      <main className="min-w-0 flex-1 px-[10px] pb-[10px] pt-[10px] lg:pt-[23px]">
        <h1 className="sr-only">Trading terminal</h1>
        <AccountBar account={account} onSelect={setAccountId} onMenu={() => setMenuOpen(true)} />

        {/* auto + 1fr rows: the tall order form (spans both rows) grows the table row, not the chart row. */}
        <div className={cn("mt-[10px] grid gap-[10px] xl:grid-rows-[auto_1fr]", bookOpen ? "xl:grid-cols-[minmax(0,1fr)_275px_296px]" : "xl:grid-cols-[minmax(0,1fr)_296px]")}>
          <div className="flex min-w-0 flex-col gap-[10px] xl:col-start-1 xl:row-start-1">
            <MarketBar market={market} onPickMarket={() => setMarketOpen(true)} bookOpen={bookOpen} onToggleBook={() => setBookOpen((v) => !v)} />
            <PriceChart market={market} />
          </div>

          <div className={cn("min-w-0 xl:row-span-2 xl:row-start-1", bookOpen ? "xl:col-start-3" : "xl:col-start-2")}>
            <OrderForm key={`${account.id}-${market.symbol}`} account={account} market={market} />
          </div>

          {bookOpen && (
            <div className="min-w-0 xl:col-start-2 xl:row-start-1">
              {/* Keyed by symbol: grouping steps differ per market, so the book starts fresh on a switch. */}
              <OrderBook key={market.symbol} market={market} />
            </div>
          )}

          <div className={cn("min-w-0 xl:col-start-1 xl:row-start-2", bookOpen && "xl:col-span-2")}>
            <PositionsPanel />
          </div>
        </div>
      </main>

      <MarketSelectDialog open={marketOpen} onClose={() => setMarketOpen(false)} markets={markets} current={market} onSelect={(m) => setSymbol(m.symbol)} />
    </div>
  );
}
