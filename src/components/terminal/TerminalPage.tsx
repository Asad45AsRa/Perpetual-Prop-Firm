"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { TraderSidebar } from "@/components/trader-dashboard/TraderSidebar";
import { AccountBar } from "./AccountBar";
import { DEFAULT_ACCOUNT_ID, MARKETS, baseMarket, terminalAccounts } from "./data";
import { MarketBar } from "./MarketBar";
import { useMarketFeed, withLive } from "./marketData";
import { MarketSelectDialog } from "./MarketSelectDialog";
import { OrderBook } from "./OrderBook";
import { OrderForm } from "./OrderForm";
import { PositionsPanel } from "./PositionsPanel";
import { PriceChart } from "./PriceChart";
import { TerminalRail } from "./TerminalRail";
import { isLive, useAccountStream, useOrderHistory, useRisk, useTradingAccounts, useFundingHistory, useChartFills, toLiveAccountView, type LiveAccount } from "./tradingApi";
import { useTabState } from "./TradingPrefs";

/**
 * Figma "Terminal Design" (1440 frame): icon rail + account bar, then
 * [market bar + chart | order book | order form] with positions under the first two columns.
 * Below xl the columns stack (chart, order form, book, tables); below lg the rail becomes the trader drawer.
 */
export function TerminalPage() {
  const [accountId, setAccountId] = useTabState<string>("account", DEFAULT_ACCOUNT_ID);
  const [bookOpen, setBookOpen] = useState(true);
  // Price clicked in the order book (n makes a repeat click on the same price count again)
  const [pickedPrice, setPickedPrice] = useState<{ price: number; n: number; symbol: string; size?: number } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [symbol, setSymbol] = useTabState<string>("market", MARKETS[0].symbol);
  const [marketOpen, setMarketOpen] = useState(false);
  // Real accounts from the backend. Until they load (or when nobody is signed in) the demo accounts stay, exactly as before.
  const { metas, status } = useTradingAccounts();
  const liveMode = status === "ready" && metas.length > 0;
  const selectedId = liveMode ? (metas.find((a) => a.id === accountId)?.id ?? metas[0].id) : null;
  const stream = useAccountStream(selectedId);
  const risk = useRisk(selectedId);
  const signal = `${stream.orders.map((o) => o.id + o.status + o.filledSize).join(",")}|${stream.fills[0]?.id ?? ""}`;
  const history = useOrderHistory(selectedId, signal);
  const funding = useFundingHistory(selectedId);
  const accounts = useMemo(
    () => (liveMode ? metas.map((m) => toLiveAccountView(m, m.id === selectedId ? stream.overview : null, m.id === selectedId ? (risk.data ?? null) : null)) : terminalAccounts),
    [liveMode, metas, selectedId, stream.overview, risk.data],
  );
  // Markets and live prices come ONLY from the backend (REST list + WS "price" frames). No sample markets.
  const { ticks, status: feedState, error: feedError } = useMarketFeed();
  const markets = Object.keys(ticks)
    .sort()
    .map((s) => withLive(baseMarket(s, ticks[s]?.marketType), ticks[s]));
  const market = markets.find((m) => m.symbol === symbol) ?? markets[0];
  const account = accounts.find((a) => a.id === (selectedId ?? accountId)) ?? accounts[0];
  const live: LiveAccount | null = isLive(account) ? account : null;
  // Chart B / S markers: executions of the selected account on the selected market only
  const chartFills = useChartFills(selectedId, market?.symbol ?? "", stream.fills, stream.socketUp);
  const chartTrades = useMemo(() => chartFills.map((f) => ({ id: f.id, time: Math.floor(Date.parse(f.createdAt) / 1000), price: Number(f.price), side: f.side, size: Number(f.size), fee: f.fee != null ? Number(f.fee) : null })), [chartFills]);

  // Nothing from the backend yet: say so instead of drawing made-up markets.
  if (!market) {
    return (
      <div className="flex min-h-screen bg-ink">
        <TerminalRail />
        <div className="lg:hidden">
          <TraderSidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
        </div>
        <main className="min-w-0 flex-1 px-[10px] pb-[10px] pt-[10px] lg:pt-[23px]">
          <h1 className="sr-only">Trading terminal</h1>
          <AccountBar account={account} accounts={accounts} onSelect={setAccountId} onMenu={() => setMenuOpen(true)} />
          <div className="mt-[10px] flex min-h-[320px] flex-col items-center justify-center gap-[10px] bg-gold-accent/[0.09] px-[24px] text-center text-[13px] text-white/60">
            {feedState === "error" ? (
              <>
                <span className="text-trade-short">Cannot reach the trading backend.</span>
                <span className="max-w-[520px] text-[11px] text-white/40">
                  {feedError} — check that the backend is running and that NEXT_PUBLIC_API_URL / NEXT_PUBLIC_WS_URL point to it. Retrying every few seconds.
                </span>
              </>
            ) : (
              <span>Connecting to the trading backend…</span>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-ink">
      <TerminalRail />
      <div className="lg:hidden">
        <TraderSidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      </div>

      <main className="min-w-0 flex-1 px-[10px] pb-[10px] pt-[10px] lg:pt-[23px]">
        <h1 className="sr-only">Trading terminal</h1>
        <AccountBar account={account} accounts={accounts} onSelect={setAccountId} onMenu={() => setMenuOpen(true)} />

        {/* Signed in without any account: the demo accounts stay visible, nothing is sent; point to the checkout */}
        {status === "ready" && metas.length === 0 && (
          <div role="status" className="mt-[10px] flex flex-wrap items-center justify-between gap-[12px] border-l-[1.5px] border-gold-accent bg-gold-accent/10 px-[16px] py-[10px] text-[13px] text-[#C9B27A]">
            <span>You don&apos;t have a trading account yet. The terminal shows a demo account until you start a challenge.</span>
            <a href="/dashboard/challenges" className="bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] px-[14px] py-[7px] text-[12px] text-ink">
              Start a challenge
            </a>
          </div>
        )}

        {/* auto + 1fr rows: the tall order form (spans both rows) grows the table row, not the chart row. */}
        <div className={cn("mt-[10px] grid gap-[10px] xl:grid-rows-[auto_1fr]", bookOpen ? "xl:grid-cols-[minmax(0,1fr)_275px_296px]" : "xl:grid-cols-[minmax(0,1fr)_296px]")}>
          <div className="flex min-w-0 flex-col gap-[10px] xl:col-start-1 xl:row-start-1">
            <MarketBar market={market} onPickMarket={() => setMarketOpen(true)} bookOpen={bookOpen} onToggleBook={() => setBookOpen((v) => !v)} feedStatus={ticks[market.symbol]?.feedStatus} />
            <PriceChart market={market} trades={chartTrades} onPickPrice={(price) => setPickedPrice({ price, n: Date.now(), symbol: market.symbol })} />
          </div>

          <div className={cn("min-w-0 xl:row-span-2 xl:row-start-1", bookOpen ? "xl:col-start-3" : "xl:col-start-2")}>
            <OrderForm key={`${account.id}-${market.symbol}`} account={account} market={market} onChanged={stream.refresh} pickedPrice={pickedPrice} />
          </div>

          {bookOpen && (
            <div className="min-w-0 xl:col-start-2 xl:row-start-1">
              {/* Keyed by symbol: grouping steps differ per market, so the book starts fresh on a switch. */}
              <OrderBook key={market.symbol} market={market} onPickPrice={(price, size) => setPickedPrice({ price, size, n: Date.now(), symbol: market.symbol })} />
            </div>
          )}

          <div className={cn("min-w-0 xl:col-start-1 xl:row-start-2", bookOpen && "xl:col-span-2")}>
            <PositionsPanel account={account} market={market} data={live ? { positions: live.positions, orders: stream.orders, fills: stream.fills, history, funding, refresh: stream.refresh } : null} />
          </div>
        </div>
      </main>

      <MarketSelectDialog open={marketOpen} onClose={() => setMarketOpen(false)} markets={markets} current={market} onSelect={(m) => setSymbol(m.symbol)} />
    </div>
  );
}