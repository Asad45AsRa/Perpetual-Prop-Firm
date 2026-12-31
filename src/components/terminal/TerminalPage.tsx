"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, CandlestickChart } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { TraderSidebar } from "@/components/trader-dashboard/TraderSidebar";
import { AccountBar } from "./AccountBar";
import { DEFAULT_ACCOUNT_ID, MARKETS, baseMarket, shortSym, terminalAccounts } from "./data";
import { MarketBar } from "./MarketBar";
import { useMarketFeed, withLive } from "./marketData";
import { MarketSelectDialog } from "./MarketSelectDialog";
import { OrderBook } from "./OrderBook";
import { OrderForm } from "./OrderForm";
import { PositionsPanel } from "./PositionsPanel";
import { PriceChart } from "./PriceChart";
import { TerminalRail } from "./TerminalRail";
import { isLive, useAccountStream, useOrderHistory, useRisk, useTradingAccounts, useFundingHistory, useChartFills, toLiveAccountView, type LiveAccount } from "./tradingApi";
import { themeVars, useTabState, useTradingPrefs } from "./TradingPrefs";
import { useHotkey } from "./hotkeys";

const goldBtn = "flex h-[44px] items-center justify-center bg-[linear-gradient(90deg,#FFFFFF_6.863%,rgb(var(--accent))_88.235%)] px-[16px] text-[14px] text-ink transition-opacity hover:opacity-90";

const MOBILE_TABS = ["Chart", "Book", "Trade", "Positions"] as const;
type MobileTab = (typeof MOBILE_TABS)[number];
const TAB_ICON: Record<MobileTab, ReactNode> = {
  // Figma icons (boxicons chart-stacked-columns, book, candles, ci menu-alt-05)
  Chart: (
    <svg viewBox="0 0 15 15" className="h-[16px] w-[16px]" fill="currentColor" aria-hidden>
      <path d="M2.5 1.25H1.25V13.125C1.25 13.4688 1.53125 13.75 1.875 13.75H13.75V12.5H2.5V1.25Z" />
      <path d="M6.875 11.25C7.21875 11.25 7.5 10.9688 7.5 10.625V3.75C7.5 3.40625 7.21875 3.125 6.875 3.125H4.375C4.03125 3.125 3.75 3.40625 3.75 3.75V10.625C3.75 10.9688 4.03125 11.25 4.375 11.25H6.875ZM6.25 4.375V7.5H5V4.375H6.25ZM11.875 11.25C12.2188 11.25 12.5 10.9688 12.5 10.625V1.875C12.5 1.53125 12.2188 1.25 11.875 1.25H9.375C9.03125 1.25 8.75 1.53125 8.75 1.875V10.625C8.75 10.9688 9.03125 11.25 9.375 11.25H11.875ZM10 2.5H11.25V5H10V2.5Z" />
    </svg>
  ),
  Book: (
    <svg viewBox="0 0 12 14" className="h-[16px] w-[14px]" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M0.649902 2.03914V11.7616C0.649902 12.5285 1.28928 13.1504 2.07865 13.1504H9.22115C10.0105 13.1504 10.6499 12.5285 10.6499 11.7616V4.67789C10.6499 4.34637 10.5182 4.02843 10.2838 3.79401C10.0494 3.55959 9.73142 3.42789 9.3999 3.42789H9.22115M0.649902 2.03914C0.649902 2.80664 1.28928 3.42789 2.07865 3.42789H9.22115M0.649902 2.03914C0.649902 1.27227 1.28928 0.650391 2.07865 0.650391H7.79303C8.58178 0.650391 9.22115 1.27227 9.22115 2.03914V3.42789" />
    </svg>
  ),
  Trade: <CandlestickChart aria-hidden className="h-[16px] w-[16px]" strokeWidth={1.5} />,
  Positions: (
    <svg viewBox="0 0 15 15" className="h-[16px] w-[16px]" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 10.625H8M3 7.5H11.75M6.75 4.375H11.75" />
    </svg>
  ),
};

/** Figma mobile / tablet bottom bar: Chart | Book | Trade | Positions, frosted accent strip fixed to the bottom (hidden on desktop). */
function MobileTabBar({ value, onChange, positions, quick, symbol }: { value: MobileTab; onChange: (t: MobileTab) => void; positions: number; quick: ((side: "long" | "short") => void) | null; symbol: string }) {
  return (
    <nav aria-label="Terminal panels" className="fixed inset-x-0 bottom-0 z-40 bg-gold-accent/25 px-[21px] py-[8px] backdrop-blur-[18px] lg:hidden">
      {quick && (
        <div className="mx-auto mb-[8px] grid max-w-[620px] grid-cols-2 gap-[6px] bg-[rgba(15,15,15,0.85)] p-[5px]">
          {/* Same look as the order form's Long / Short toggle (tinted fill, coloured text, arrow), symbol small beside */}
          <button type="button" onClick={() => quick("long")} className="flex h-[38px] items-center justify-center gap-[6px] bg-trade-long/15 text-[13px] text-trade-long transition-colors hover:bg-trade-long/25 active:scale-[0.98]">
            <ArrowUpRight aria-hidden className="h-[14px] w-[14px]" />
            Long <span className="text-[11px] text-trade-long/70">{symbol}</span>
          </button>
          <button type="button" onClick={() => quick("short")} className="flex h-[38px] items-center justify-center gap-[6px] bg-trade-short/15 text-[13px] text-trade-short transition-colors hover:bg-trade-short/25 active:scale-[0.98]">
            <ArrowDownRight aria-hidden className="h-[14px] w-[14px]" />
            Short <span className="text-[11px] text-trade-short/70">{symbol}</span>
          </button>
        </div>
      )}
      <div role="tablist" className="mx-auto grid max-w-[620px] grid-cols-4">
        {MOBILE_TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={value === t}
            onClick={() => onChange(t)}
            className={cn("flex h-[43px] flex-col items-center justify-center gap-[3px] rounded-[2px] text-[12px] transition-colors", value === t ? "bg-gold-accent/50 text-white" : "text-white/55 hover:text-white")}
          >
            <span className="relative">
              {TAB_ICON[t]}
              {t === "Positions" && positions > 0 && (
                <span aria-label={`${positions} open`} className="absolute -right-[14px] -top-[6px] min-w-[15px] bg-gold-accent px-[3px] text-center text-[10px] leading-[15px] text-white">
                  {positions}
                </span>
              )}
            </span>
            {t}
          </button>
        ))}
      </div>
    </nav>
  );
}

/** Figma notice card over the trading area (breached account / no account). */
function TerminalNotice({ title, titleClass, children, actions, onDismiss }: { title: string; titleClass: string; children: ReactNode; actions: ReactNode; onDismiss: () => void }) {
  // Esc or a click anywhere outside the card closes it (the terminal stays usable afterwards).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onDismiss();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss]);
  // The page behind the notice does not scroll while it is shown (same as the popups)
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);
  return (
    <div onClick={(e) => e.target === e.currentTarget && onDismiss()} className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 px-[12px] backdrop-blur-[3px]">
      <div role="alertdialog" aria-modal="true" aria-labelledby="terminal-notice-title" aria-describedby="terminal-notice-text" className="w-full max-w-[380px] border border-gold-accent/20 [background:linear-gradient(rgb(var(--accent)/0.11),rgb(var(--accent)/0.11)),#0F0F0F] px-[16px] pb-[16px] pt-[22px] text-center shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
        <h2 id="terminal-notice-title" className={cn("text-[22px] leading-tight", titleClass)}>
          {title}
        </h2>
        <p id="terminal-notice-text" className="mx-auto mt-[8px] max-w-[300px] text-[12px] leading-[1.4] text-white/60">
          {children}
        </p>
        <div className="mt-[20px]">{actions}</div>
      </div>
    </div>
  );
}

const BREACH_LIMIT: Record<string, string> = { DAILY_LOSS_BREACH: "Daily Loss Limit", MAX_DRAWDOWN_BREACH: "Max Drawdown Limit" };

/**
 * Figma "Terminal Design" (1440 frame): icon rail + account bar, then
 * [market bar + chart | order book | order form] with positions under the first two columns.
 * Below xl the columns stack (chart, order form, book, tables); below lg the rail becomes the trader drawer.
 */
export function TerminalPage() {
  const [accountId, setAccountId] = useTabState<string>("account", DEFAULT_ACCOUNT_ID);
  const [bookOpen, setBookOpen] = useState(true);
  // Order panel scrolls on its own (no chaining to the page), so it must end inside the viewport from wherever it sits:
  // before it sticks its top is below the header, after sticking it is 10px.
  const panelEl = useRef<HTMLDivElement | null>(null);
  const fitPanel = useRef(() => {});
  // Callback ref: the panel mounts after the first render (accounts loading), so fit it when it appears
  const panelRef = useCallback((el: HTMLDivElement | null) => {
    panelEl.current = el;
    if (el) fitPanel.current();
  }, []);
  useEffect(() => {
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = panelEl.current;
        if (el) el.style.setProperty("--panel-max", `${Math.max(200, window.innerHeight - Math.max(el.getBoundingClientRect().top, 10) - 10)}px`);
      });
    };
    fitPanel.current = fit;
    fit();
    window.addEventListener("scroll", fit, { passive: true });
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);
  // Price clicked in the order book (n makes a repeat click on the same price count again)
  const [pickedPrice, setPickedPrice] = useState<{ price: number; n: number; symbol: string; size?: number } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [symbol, setSymbol] = useTabState<string>("market", MARKETS[0].symbol);
  const [marketOpen, setMarketOpen] = useState(false);
  useHotkey("k", () => setMarketOpen(true), { mod: true });
  const [{ bookLayout, theme }] = useTradingPrefs();
  const themeStyle = themeVars(theme) as CSSProperties;
  // Phones and tablets (below xl) show one panel at a time, picked in the bottom tab bar
  const [mobileTab, setMobileTab] = useTabState<MobileTab>("mobileTab", "Chart", MOBILE_TABS);
  const onlyOn = (t: MobileTab) => (mobileTab === t ? "" : "max-lg:hidden");
  // Mobile quick Long / Short (Chart and Book tabs): opens the Trade tab with that side selected
  const [pickedSide, setPickedSide] = useState<{ side: "long" | "short"; n: number } | null>(null);
  const quickTrade = (side: "long" | "short") => {
    setPickedSide({ side, n: Date.now() });
    setMobileTab("Trade");
  };
  const showQuick = mobileTab === "Chart" || mobileTab === "Book";
  // Also on <html> while the terminal is open: menus portalled to <body> (Dropdown) pick up the theme too
  useEffect(() => {
    const root = document.documentElement;
    const vars = Object.entries(themeVars(theme));
    for (const [k, v] of vars) root.style.setProperty(k, v);
    // Scrollbars follow the theme only while the terminal is open (globals.css .terminal-theme)
    root.classList.add("terminal-theme");
    return () => {
      vars.forEach(([k]) => root.style.removeProperty(k));
      root.classList.remove("terminal-theme");
    };
  }, [theme]);
  // Real accounts from the backend. Until they load (or when nobody is signed in) the demo accounts stay, exactly as before.
  const { metas, status } = useTradingAccounts();
  const liveMode = status === "ready" && metas.length > 0;
  const noAccount = status === "ready" && metas.length === 0;
  // Which notice was closed (by clicking outside / Esc): "none" for the no-account card, else the breached account id. Reload shows it again.
  const [dismissed, setDismissed] = useState<string | null>(null);
  // The notices wait a moment after the terminal opens, so the trader sees the terminal first
  const [noticeReady, setNoticeReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setNoticeReady(true), 2000);
    return () => clearTimeout(t);
  }, []);
  const selectedId = liveMode ? (metas.find((a) => a.id === accountId)?.id ?? metas[0].id) : null;
  const stream = useAccountStream(selectedId);
  const risk = useRisk(selectedId);
  const signal = `${stream.orders.map((o) => o.id + o.status + o.filledSize).join(",")}|${stream.fills[0]?.id ?? ""}`;
  const history = useOrderHistory(selectedId, signal);
  const funding = useFundingHistory(selectedId);
  const accounts = useMemo(
    () => {
      // A requested payout on ANY account locks trading on all of the trader's accounts until it is paid
      const payoutPending = metas.some((m) => m.payoutPhase);
      return liveMode ? metas.map((m) => toLiveAccountView(m, m.id === selectedId ? stream.overview : null, m.id === selectedId ? (risk.data ?? null) : null, payoutPending)) : terminalAccounts;
    },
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
  const showNoAccount = noticeReady && noAccount && dismissed !== "none";
  const showBreached = noticeReady && !noAccount && !!live?.breached && dismissed !== live.id;
  const showDemoPassed = noticeReady && !noAccount && !!live?.demoPassed && dismissed !== live.id;
  const dismiss = () => setDismissed(noAccount ? "none" : (live?.id ?? null));
  // Chart B / S markers: executions of the selected account on the selected market only
  const chartFills = useChartFills(selectedId, market?.symbol ?? "", stream.fills, stream.socketUp);
  const chartTrades = useMemo(() => chartFills.map((f) => ({ id: f.id, time: Math.floor(Date.parse(f.createdAt) / 1000), price: Number(f.price), side: f.side, size: Number(f.size), fee: f.fee != null ? Number(f.fee) : null })), [chartFills]);

  // Nothing from the backend yet: say so instead of drawing made-up markets.
  if (!market) {
    return (
      <div className="flex min-h-screen bg-ink" style={themeStyle}>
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
    <div className="flex min-h-screen bg-ink" style={themeStyle}>
      <TerminalRail />
      <div className="lg:hidden">
        <TraderSidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      </div>

      <main className={cn("min-w-0 flex-1 px-[10px] pt-[10px] lg:pt-[23px] lg:pb-[10px]", showQuick ? "pb-[144px]" : "pb-[80px]")}>
        <h1 className="sr-only">Trading terminal</h1>
        {/* No account: the demo figures in the bar are not the user's, so they are dimmed with the rest */}
        <div className={cn(showNoAccount && "opacity-40 blur-[3px]")}>
          <AccountBar account={account} accounts={accounts} onSelect={setAccountId} onMenu={() => setMenuOpen(true)} />
        </div>

        <div className="relative">
        {/* Signed in without any account, or the selected account is breached: the trading area is covered (the account bar stays usable to switch). */}
        {showNoAccount ? (
          <TerminalNotice onDismiss={dismiss} title="No Active Trading Account" titleClass="text-white" actions={<Link href="/dashboard/challenges" className={goldBtn}>Explore Challenges</Link>}>
            You don&apos;t have an active trading account yet. Get started by choosing a challenge and begin your trading journey with Perpeye.
          </TerminalNotice>
        ) : showDemoPassed && live ? (
          <TerminalNotice
            onDismiss={dismiss}
            title="Demo Passed"
            titleClass="text-trade-long"
            actions={
              <div className="grid grid-cols-2 gap-[10px]">
                <Link href="/dashboard/demo" className="flex h-[44px] items-center justify-center bg-white/[0.06] px-[12px] text-[14px] text-white transition-colors hover:bg-white/[0.1]">
                  Start New Demo
                </Link>
                <Link href="/dashboard/challenges" className={goldBtn}>
                  Buy Challenge
                </Link>
              </div>
            }
          >
            You reached the demo profit target. Demo accounts have only the challenge phase, so there is no funded stage. Buy a challenge to get funded.
          </TerminalNotice>
        ) : (
          showBreached && live && (
            <TerminalNotice
              onDismiss={dismiss}
              title={live.demo ? "Demo Breached" : "Account Breached"}
              titleClass="text-trade-short"
              actions={
                <div className="grid grid-cols-2 gap-[10px]">
                  <Link href="/dashboard" className="flex h-[44px] items-center justify-center bg-white/[0.06] px-[12px] text-[14px] text-white transition-colors hover:bg-white/[0.1]">
                    Go to Dashboard
                  </Link>
                  {live.demo ? (
                    <Link href="/dashboard/demo" className={goldBtn}>
                      Start New Demo
                    </Link>
                  ) : (
                    <Link href="/dashboard/challenges" className={goldBtn}>
                      Buy New Challenge
                    </Link>
                  )}
                </div>
              }
            >
              {live.breachType && BREACH_LIMIT[live.breachType]
                ? `Your ${live.demo ? "demo" : "account"} has been breached because you exceeded your ${BREACH_LIMIT[live.breachType]}.`
                : `Your ${live.demo ? "demo" : "account"} has been breached and is no longer active for trading.`}
            </TerminalNotice>
          )
        )}

        {/* auto + 1fr rows: the tall order form (spans both rows) grows the table row, not the chart row. */}
        <div inert={showNoAccount || showBreached || showDemoPassed} className={cn("mt-[10px] grid gap-[10px] lg:grid-cols-[minmax(0,1fr)_296px] lg:grid-rows-[auto_1fr]", bookOpen && (bookLayout === "large" ? "xl:grid-cols-[minmax(0,1fr)_480px_296px]" : "xl:grid-cols-[minmax(0,1fr)_275px_296px]"))}>
          <div className="flex min-w-0 flex-col gap-[10px] lg:col-start-1 lg:row-start-1">
            <MarketBar market={market} onPickMarket={() => setMarketOpen(true)} bookOpen={bookOpen} onToggleBook={() => setBookOpen((v) => !v)} feedStatus={ticks[market.symbol]?.feedStatus} />
            <div className={onlyOn("Chart")}>
              <PriceChart market={market} trades={chartTrades} onPickPrice={(price) => setPickedPrice({ price, n: Date.now(), symbol: market.symbol })} />
            </div>
          </div>

          <div ref={panelRef} className={cn(onlyOn("Trade"), "min-w-0 lg:sticky lg:top-[10px] lg:row-span-2 lg:row-start-1 lg:max-h-[var(--panel-max,calc(100vh-20px))] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden lg:col-start-2", bookOpen && "xl:col-start-3")}>
            <OrderForm key={`${account.id}-${market.symbol}`} account={account} market={market} onChanged={stream.refresh} pickedPrice={pickedPrice} pickedSide={pickedSide} />
          </div>

          {/* Desktop: shown when the book is toggled open. Mobile / tablet: the Book tab. */}
          <div className={cn(onlyOn("Book"), "min-w-0 lg:max-xl:hidden xl:col-start-2 xl:row-start-1", !bookOpen && "xl:hidden")}>
            {/* Keyed by symbol: grouping steps differ per market, so the book starts fresh on a switch. A book click fills the ticket, so mobile jumps to Trade. */}
            <OrderBook
              key={market.symbol}
              market={market}
              onPickPrice={(price, size) => {
                setPickedPrice({ price, size, n: Date.now(), symbol: market.symbol });
                setMobileTab("Trade");
              }}
            />
          </div>

          <div className={cn(onlyOn("Positions"), "min-w-0 lg:col-start-1 lg:row-start-2", bookOpen && "xl:col-span-2")}>
            <PositionsPanel account={account} market={market} data={live ? { positions: live.positions, orders: stream.orders, fills: stream.fills, history, funding, refresh: stream.refresh } : null} />
          </div>
        </div>
        </div>
      </main>

      <MobileTabBar value={mobileTab} onChange={setMobileTab} positions={live?.positions.length ?? 0} quick={showQuick ? quickTrade : null} symbol={shortSym(market.symbol)} />
      <MarketSelectDialog open={marketOpen} onClose={() => setMarketOpen(false)} markets={markets} current={market} onSelect={(m) => setSymbol(m.symbol)} />
    </div>
  );
}