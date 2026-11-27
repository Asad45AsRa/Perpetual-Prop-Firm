"use client";

import { useState, type ReactNode } from "react";
import { Download, Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  POSITION_TABS,
  fmtNum,
  fmtUsd,
  fundingHistory,
  isLongSide,
  market,
  openOrders,
  orderHistory,
  tradeHistory,
  type PositionTab,
  type Side,
} from "./data";
import { Checkbox, MarketIcon } from "./ui";

type Column = { label: string; className?: string };

const MarketCell = () => (
  <span className="flex items-center gap-[10px] text-white">
    <MarketIcon symbol={market.symbol} icon={market.icon} size={27} />
    {market.symbol}
  </span>
);
const SideCell = ({ side }: { side: Side }) => <span className={isLongSide(side) ? "text-trade-long" : "text-trade-short"}>{side}</span>;
const Time = ({ children }: { children: ReactNode }) => <span className="text-white/50">{children}</span>;

const EMPTY: Record<PositionTab, [string, string]> = {
  "Active position": ["No open positions", "Your open positions will appear here."],
  "Open orders": ["No open orders", "Your open orders will appear here."],
  "Trade history": ["No trades yet", "Your filled trades will appear here."],
  "Order history": ["No orders yet", "Your past orders will appear here."],
  "Funding history": ["No funding payments", "Funding paid or received on your positions will appear here."],
};

function tableFor(tab: PositionTab): { columns: Column[]; rows: ReactNode[][] } {
  switch (tab) {
    case "Active position":
      return {
        columns: ["Market", "Position value", "Entry price", "Mark price", "Unrealized P&L", "Risk stop", "TP / SL", "Actions"].map((label) => ({ label })),
        rows: [],
      };
    case "Open orders":
      return {
        columns: ["Market", "Side", "Size", "Time (UTC)", "Type", "Price", "Trigger", "TP / SL", "Reduce only", "Status"].map((label) => ({ label })),
        rows: openOrders.map((o) => [<MarketCell key="m" />, <SideCell key="s" side={o.side} />, fmtNum(o.size, 5), <Time key="t">{o.time}</Time>, o.type, fmtNum(o.price), o.trigger ? fmtUsd(o.trigger) : "—", "—", o.reduceOnly ? "Yes" : "No", o.status]),
      };
    case "Trade history":
      return {
        columns: [...["Market", "Side", "Size", "Time (UTC)", "Execution", "Fill price", "Trade value", "Fee", "Net P&L"].map((label) => ({ label })), { label: "Share", className: "text-right" }],
        rows: tradeHistory.map((f) => [
          <MarketCell key="m" />,
          <SideCell key="s" side={f.side} />,
          fmtNum(f.size, 5),
          <Time key="t">{f.time}</Time>,
          f.execution,
          fmtNum(f.fillPrice),
          fmtUsd(f.value),
          fmtUsd(f.fee, 4),
          <span key="p" className={f.pnl < 0 ? "text-trade-short" : "text-trade-long"}>
            {fmtUsd(f.pnl)}
          </span>,
          // TODO(design): share card for a fill; the button is in Figma but its sheet isn't designed yet.
          <span key="sh" className="flex justify-end">
            <button type="button" aria-label="Share trade" className="text-white/70 hover:text-white">
              <Download className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </button>
          </span>,
        ]),
      };
    case "Order history":
      return {
        columns: ["Market", "Side", "Size", "Time (UTC)", "Type", "Price", "Trigger", "Reduce only", "Status"].map((label) => ({ label })),
        rows: orderHistory.map((o) => [
          <MarketCell key="m" />,
          <SideCell key="s" side={o.side} />,
          fmtNum(o.size, 5),
          <Time key="t">{o.time}</Time>,
          o.type,
          fmtNum(o.price),
          o.trigger ? fmtUsd(o.trigger) : "—",
          o.reduceOnly ? "Yes" : "No",
          <span key="st" className={o.status === "Rejected" ? "text-trade-short" : o.status === "Filled" ? "text-trade-long" : "text-white"}>
            {o.status}
          </span>,
        ]),
      };
    case "Funding history":
      return {
        columns: ["Market", "Side", "Size", "Time (UTC)", "Funding rate", "Payment"].map((label) => ({ label })),
        rows: fundingHistory.map((f) => [
          <MarketCell key="m" />,
          <SideCell key="s" side={f.side} />,
          fmtNum(f.size, 5),
          <Time key="t">{f.time}</Time>,
          `${f.rate.toFixed(4)}%`,
          <span key="p" className={f.payment < 0 ? "text-trade-short" : "text-trade-long"}>
            {fmtUsd(f.payment, 4)}
          </span>,
        ]),
      };
  }
}

/** Figma bottom panel: five tabs, market filter, expand; each tab is a table with its own empty state. */
export function PositionsPanel() {
  const [tab, setTab] = useState<PositionTab>("Active position");
  const [currentOnly, setCurrentOnly] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const { columns, rows } = tableFor(tab);
  const [emptyTitle, emptyText] = EMPTY[tab];
  const grid = { gridTemplateColumns: `repeat(${columns.length}, minmax(max-content, 1fr))` };

  return (
    <section aria-label="Positions and history" className={cn("flex flex-col bg-gold-accent/[0.09]", expanded ? "min-h-[880px]" : "min-h-[618px]")}>
      <div className="flex h-[45px] shrink-0 items-center border-b border-white/[0.06]">
        <div role="tablist" aria-label="Positions" className="flex h-full min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          {POSITION_TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={t === tab}
              onClick={() => setTab(t)}
              className={cn(
                "h-full shrink-0 whitespace-nowrap border-b px-[21px] text-[12px] leading-none transition-colors",
                t === tab ? "border-gold-accent text-white" : "border-transparent text-white/50 hover:text-white/80",
              )}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="hidden shrink-0 items-center gap-[16px] pr-[13px] md:flex">
          <Checkbox checked={currentOnly} onChange={setCurrentOnly} label="Current market only" size="text-[10px]" />
          <span className="whitespace-nowrap text-[10px] text-white/50">{tab === "Active position" ? "All markets · selected account" : "BTC / USD"}</span>
          {tab === "Open orders" && openOrders.length > 0 && (
            // TODO(backend): cancel all open orders on the selected account.
            <button type="button" className="text-[10px] text-trade-short">
              Cancel all
            </button>
          )}
          <button type="button" onClick={() => setExpanded((v) => !v)} aria-label={expanded ? "Collapse panel" : "Expand panel"} className="text-white/70 hover:text-white">
            {expanded ? <Minimize2 className="h-[16px] w-[16px]" /> : <Maximize2 className="h-[16px] w-[16px]" />}
          </button>
        </div>
      </div>

      {/* One grid for header + rows so columns size to their widest cell and stay aligned; wide tables scroll sideways. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-x-auto">
        <div role="table" aria-label={tab} className="grid min-w-full" style={grid}>
          <div role="row" className="contents">
            {columns.map((c, j) => (
              <span
                key={c.label}
                role="columnheader"
                className={cn(
                  "flex h-[44px] items-center whitespace-nowrap border-b-[0.7px] border-gold-accent/10 bg-gold-accent/15 pr-[16px] text-[12px] text-white/50",
                  j === 0 && "pl-[21px]",
                  j === columns.length - 1 && "justify-end pr-[21px]",
                  c.className,
                )}
              >
                {c.label}
              </span>
            ))}
          </div>
          {rows.map((cells, i) => (
            <div key={i} role="row" className="contents">
              {cells.map((c, j) => (
                <span
                  key={j}
                  role="cell"
                  className={cn(
                    "flex h-[57.5px] items-center whitespace-nowrap border-b border-white/[0.06] pr-[16px] text-[14px] text-white",
                    j === 0 && "pl-[21px]",
                    j === cells.length - 1 && "justify-end pr-[21px]",
                  )}
                >
                  {c}
                </span>
              ))}
            </div>
          ))}
        </div>

        {rows.length === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center gap-[10px] py-[80px] text-center">
            <p className="text-[18px] leading-none text-white">{emptyTitle}</p>
            <p className="text-[12px] leading-none text-white/50">{emptyText}</p>
          </div>
        )}
      </div>
    </section>
  );
}
