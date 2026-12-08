"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Download, Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { cancelAllOrders, cancelOrder, closeAllPositions, closePosition, errorText, isLive, type ApiFill, type ApiFunding, type ApiOrder, type ApiPosition, type LiveAccount } from "./tradingApi";
import {
  MARKETS,
  POSITION_TABS,
  fmtNum,
  fmtUsd,
  fundingHistory,
  isLongSide,
  market,
  openOrders,
  orderHistory,
  tradeHistory,
  type Market,
  type PositionTab,
  type Side,
  type TerminalAccount,
} from "./data";
import { Checkbox, MarketIcon } from "./ui";
import { ProtectionEditor, RestingOrderEditor } from "./OrderEditor";
import { useConfirm, useTradingPrefs } from "./TradingPrefs";

type Column = { label: string; className?: string };

const MarketCell = ({ symbol = market.symbol, note }: { symbol?: string; note?: ReactNode }) => (
  <span className="flex items-center gap-[10px] text-white">
    <MarketIcon symbol={symbol} icon={MARKETS.find((m) => m.symbol === symbol)?.icon} size={27} />
    {symbol}
    {note}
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

/** Real account data (backend). `null` keeps the demo tables. */
export type PanelData = { positions: ApiPosition[]; orders: ApiOrder[]; fills: ApiFill[]; history: ApiOrder[]; funding: ApiFunding[]; refresh: () => void };

const utc = (iso: string) => iso.slice(0, 16).replace("T", " ");
const ORDER_TYPE: Record<ApiOrder["type"], string> = { MARKET: "Market", LIMIT: "Limit", STOP_MARKET: "Stop market", STOP_LIMIT: "Stop limit", TAKE_PROFIT: "Take profit", STOP_LOSS: "Stop loss" };
const sideOf = (s: "BUY" | "SELL"): Side => (s === "BUY" ? "Buy" : "Sell");
/** Final status from the committed lifecycle: an expired order is stored as CANCELED + lifecycle EXPIRED. */
const finalStatus = (o: ApiOrder) =>
  o.status === "FILLED" ? "Filled" : o.status === "REJECTED" ? "Rejected" : o.status === "CANCELED" ? (o.lifecycle === "EXPIRED" || o.cancelReason === "EXPIRED" ? "Expired" : "Cancelled") : o.status === "PARTIALLY_FILLED" ? "Partial" : "Open";

type Editing = { kind: "position"; symbol: string } | { kind: "order"; id: string } | null;
type Live = { data: PanelData; symbol: string | null; closing: string | null; onClose: (symbol: string) => void; canceling: string | null; onCancel: (orderId: string) => void; onEdit: (e: Editing) => void };

function liveTable(tab: PositionTab, { data, symbol, closing, onClose, canceling, onCancel, onEdit }: Live): { columns: Column[]; rows: ReactNode[][] } {
  const keep = <T extends { symbol: string }>(rows: T[]) => (symbol ? rows.filter((r) => r.symbol === symbol) : rows);
  const typeOfOrder = new Map(data.history.map((o) => [o.id, ORDER_TYPE[o.type]]));
  switch (tab) {
    case "Active position":
      return {
        columns: ["Market", "Position value", "Entry price", "Mark price", "Unrealized P&L", "Risk stop", "TP / SL", "Actions"].map((label) => ({ label })),
        rows: data.positions.map((p) => {
          const exits = data.orders.filter((o) => o.symbol === p.symbol && (o.type === "TAKE_PROFIT" || o.type === "STOP_LOSS") && o.triggerPrice);
          const tp = exits.find((o) => o.type === "TAKE_PROFIT");
          const sl = exits.find((o) => o.type === "STOP_LOSS");
          const pnl = Number(p.unrealizedPnl);
          return [
            <MarketCell key="m" symbol={p.symbol} note={<span className={cn("text-[12px]", p.side === "LONG" ? "text-trade-long" : "text-trade-short")}>{p.side === "LONG" ? "Long" : "Short"} {p.leverage}×</span>} />,
            fmtUsd(Number(p.notional)),
            fmtNum(Number(p.entryPrice)),
            fmtNum(Number(p.markPrice)),
            <span key="p" className={pnl < 0 ? "text-trade-short" : "text-trade-long"}>
              {fmtUsd(pnl)}
            </span>,
            // The backend closes positions on a daily / max drawdown breach at account level (cross margin); there is no per-position stop price.
            "—",
            <span key="tpsl" className="flex items-center gap-[10px]">
              {tp || sl ? [tp && `TP ${fmtNum(Number(tp.triggerPrice))}${tp.exitExecution === "LIMIT" ? " (limit)" : ""}`, sl && `SL ${fmtNum(Number(sl.triggerPrice))}${sl.exitExecution === "LIMIT" ? " (limit)" : ""}`].filter(Boolean).join(" / ") : "—"}
              <button type="button" onClick={() => onEdit({ kind: "position", symbol: p.symbol })} className="text-[12px] text-gold-accent hover:underline" aria-label={`${tp || sl ? "Edit" : "Add"} TP / SL for ${p.symbol}`}>
                {tp || sl ? "Edit" : "Add"}
              </button>
            </span>,
            <button key="a" type="button" disabled={closing === p.symbol} onClick={() => onClose(p.symbol)} className="text-[12px] text-trade-short disabled:opacity-50">
              {closing === p.symbol ? "Closing…" : "Close"}
            </button>,
          ];
        }),
      };
    case "Open orders":
      return {
        columns: ["Market", "Side", "Size", "Time (UTC)", "Type", "Price", "Trigger", "TP / SL", "Reduce only", "Status", "Actions"].map((label) => ({ label })),
        rows: keep(data.orders).map((o) => [
          <MarketCell key="m" symbol={o.symbol} />,
          <SideCell key="s" side={sideOf(o.side)} />,
          fmtNum(Number(o.size) - Number(o.filledSize), 5),
          <Time key="t">{utc(o.createdAt)}</Time>,
          ORDER_TYPE[o.type],
          o.limitPrice ? fmtNum(Number(o.limitPrice)) : "—",
          o.triggerPrice ? fmtUsd(Number(o.triggerPrice)) : "—",
          "—",
          o.reduceOnly ? "Yes" : "No",
          finalStatus(o),
          <span key="c" className="flex items-center gap-[12px]">
            {o.type !== "MARKET" && (
              <button type="button" onClick={() => onEdit({ kind: "order", id: o.id })} className="text-[12px] text-gold-accent hover:underline">
                Edit
              </button>
            )}
            <button type="button" disabled={canceling === o.id} onClick={() => onCancel(o.id)} className="text-[12px] text-trade-short disabled:opacity-50">
              {canceling === o.id ? "Cancelling…" : "Cancel"}
            </button>
          </span>,
        ]),
      };
    case "Trade history":
      return {
        columns: [...["Market", "Side", "Size", "Time (UTC)", "Execution", "Fill price", "Trade value", "Fee", "Net P&L"].map((label) => ({ label })), { label: "Share", className: "text-right" }],
        rows: keep(data.fills).map((f) => {
          const net = Number(f.realizedPnl) - Number(f.fee);
          return [
            <MarketCell key="m" symbol={f.symbol} />,
            <SideCell key="s" side={sideOf(f.side)} />,
            fmtNum(Number(f.size), 5),
            <Time key="t">{utc(f.createdAt)}</Time>,
            typeOfOrder.get(f.orderId) ?? (f.liquidity === "MAKER" ? "Maker" : "Taker"),
            fmtNum(Number(f.price)),
            fmtUsd(Number(f.price) * Number(f.size)),
            fmtUsd(Number(f.fee), 4),
            <span key="p" className={net < 0 ? "text-trade-short" : "text-trade-long"}>
              {fmtUsd(net)}
            </span>,
            <span key="sh" className="flex justify-end">
              <button type="button" aria-label="Share trade" className="text-white/70 hover:text-white">
                <Download className="h-[18px] w-[18px]" strokeWidth={1.5} />
              </button>
            </span>,
          ];
        }),
      };
    case "Order history":
      return {
        columns: ["Market", "Side", "Size", "Time (UTC)", "Type", "Price", "Trigger", "Reduce only", "Status"].map((label) => ({ label })),
        rows: keep(data.history).map((o) => {
          const status = finalStatus(o);
          const price = o.limitPrice ?? o.avgFillPrice;
          return [
            <MarketCell key="m" symbol={o.symbol} />,
            <SideCell key="s" side={sideOf(o.side)} />,
            fmtNum(Number(o.size), 5),
            <Time key="t">{utc(o.createdAt)}</Time>,
            ORDER_TYPE[o.type],
            price ? fmtNum(Number(price)) : "—",
            o.triggerPrice ? fmtUsd(Number(o.triggerPrice)) : "—",
            o.reduceOnly ? "Yes" : "No",
            <span key="st" className={status === "Rejected" ? "text-trade-short" : status === "Filled" ? "text-trade-long" : "text-white"}>
              {status}
            </span>,
          ];
        }),
      };
    case "Funding history":
      return {
        columns: ["Market", "Side", "Size", "Time (UTC)", "Funding rate", "Payment"].map((label) => ({ label })),
        rows: keep(data.funding).map((f) => {
          const pay = Number(f.amount ?? 0);
          return [
            <MarketCell key="m" symbol={f.symbol} />,
            <SideCell key="s" side={f.side === "LONG" ? "Long" : "Short"} />,
            fmtNum(Number(f.size), 5),
            <Time key="t">{utc(f.time)}</Time>,
            // Backend stores the hourly rate as a fraction; the table shows percent.
            `${(Number(f.rate ?? 0) * 100).toFixed(4)}%`,
            <span key="p" className={pay < 0 ? "text-trade-short" : "text-trade-long"}>
              {fmtUsd(pay, 4)}
            </span>,
          ];
        }),
      };
  }
}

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
export function PositionsPanel({ account, market: current, data = null }: { account?: TerminalAccount | LiveAccount; market?: Market; data?: PanelData | null }) {
  const [tab, setTab] = useState<PositionTab>("Active position");
  const [currentOnly, setCurrentOnly] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [closing, setClosing] = useState<string | null>(null);
  const [canceling, setCanceling] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [prefs] = useTradingPrefs();
  const { ask, dialog: confirmDialog } = useConfirm();
  const liveAccount = account && isLive(account) ? account : null;
  // A notice belongs to the action that raised it: drop it on a tab change and after a few seconds (no stale messages)
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8_000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => setNotice(null), [tab]);
  const onClose = async (sym: string) => {
    if (!liveAccount) return;
    setClosing(sym);
    setNotice(null);
    try {
      await closePosition(liveAccount.id, sym);
      data?.refresh();
    } catch (e) {
      setNotice(errorText(e));
    } finally {
      setClosing(null);
    }
  };
  const onCancelOne = async (orderId: string) => {
    if (!liveAccount) return;
    const o = data?.orders.find((x) => x.id === orderId);
    const ok = await ask(
      {
        title: "Cancel this order?",
        body: o ? `${o.side === "BUY" ? "Buy" : "Sell"} ${fmtNum(Number(o.size) - Number(o.filledSize), 5)} ${o.symbol} · ${ORDER_TYPE[o.type]}${o.limitPrice ? ` @ ${fmtNum(Number(o.limitPrice))}` : ""}${o.triggerPrice ? `, trigger ${fmtNum(Number(o.triggerPrice))}` : ""}${o.type === "TAKE_PROFIT" || o.type === "STOP_LOSS" ? ". This removes protection from the position." : ""}` : "The order will be removed.",
        confirm: "Cancel order",
        danger: true,
      },
      !prefs.confirmCancels,
    );
    if (!ok) return;
    setCanceling(orderId);
    setNotice(null);
    try {
      await cancelOrder(liveAccount.id, orderId);
      data?.refresh();
    } catch (e) {
      setNotice(errorText(e));
    } finally {
      setCanceling(null);
    }
  };
  const onCloseAll = async () => {
    if (!liveAccount) return;
    setNotice(null);
    try {
      const res = await closeAllPositions(liveAccount.id);
      const failed = res.results.filter((r) => r.error);
      if (failed.length) setNotice(`Not closed: ${failed.map((f) => `${f.symbol} (${f.error?.message})`).join("; ")}`);
      data?.refresh();
    } catch (e) {
      setNotice(errorText(e));
    }
  };
  const onCancelAll = async () => {
    if (!liveAccount) return;
    const n = data?.orders.length ?? 0;
    const ok = await ask(
      { title: "Cancel all open orders?", body: `${n} order${n === 1 ? "" : "s"} will be cancelled, including any TP / SL protecting your positions.`, confirm: "Cancel all", danger: true },
      !prefs.confirmCancels,
    );
    if (!ok) return;
    setNotice(null);
    try {
      await cancelAllOrders(liveAccount.id);
      data?.refresh();
    } catch (e) {
      setNotice(errorText(e));
    }
  };
  const { columns, rows } = data ? liveTable(tab, { data, symbol: currentOnly && tab !== "Active position" ? (current?.symbol ?? null) : null, closing, onClose: (sym) => void onClose(sym), canceling, onCancel: (id) => void onCancelOne(id), onEdit: setEditing }) : tableFor(tab);
  // The edited row can disappear (filled, cancelled, closed): the editor then closes itself
  const editPos = editing?.kind === "position" ? data?.positions.find((p) => p.symbol === editing.symbol) : undefined;
  const editOrder = editing?.kind === "order" ? data?.orders.find((o) => o.id === editing.id) : undefined;
  const hasOpenOrders = data ? data.orders.length > 0 : openOrders.length > 0;
  const [emptyTitle, emptyText] = EMPTY[tab];
  const grid = { gridTemplateColumns: `repeat(${columns.length}, minmax(max-content, 1fr))` };

  return (
    <section aria-label="Positions and history" className={cn("flex flex-col bg-gold-accent/[0.09]", expanded ? "min-h-[880px]" : "min-h-[618px]")}>
      {confirmDialog}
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
          <span className="whitespace-nowrap text-[10px] text-white/50">{tab === "Active position" ? "All markets · selected account" : `${current?.symbol ?? "BTC"} / USD`}</span>
          {tab === "Active position" && data && data.positions.length > 0 && (
            <button type="button" onClick={() => void onCloseAll()} className="text-[10px] text-trade-short">
              Close all
            </button>
          )}
          {tab === "Open orders" && hasOpenOrders && (
            <button type="button" onClick={() => void onCancelAll()} className="text-[10px] text-trade-short">
              Cancel all
            </button>
          )}
          <button type="button" onClick={() => setExpanded((v) => !v)} aria-label={expanded ? "Collapse panel" : "Expand panel"} className="text-white/70 hover:text-white">
            {expanded ? <Minimize2 className="h-[16px] w-[16px]" /> : <Maximize2 className="h-[16px] w-[16px]" />}
          </button>
        </div>
      </div>

      {notice && (
        <p role="alert" className="px-[21px] py-[8px] text-[12px] text-trade-short">
          {notice}
        </p>
      )}
      {liveAccount && data && editPos && tab === "Active position" && (
        <ProtectionEditor
          key={editPos.symbol}
          accountId={liveAccount.id}
          position={editPos}
          exits={data.orders.filter((o) => o.symbol === editPos.symbol && (o.type === "TAKE_PROFIT" || o.type === "STOP_LOSS"))}
          onDone={data.refresh}
          onClose={() => setEditing(null)}
        />
      )}
      {liveAccount && data && editOrder && tab === "Open orders" && <RestingOrderEditor key={editOrder.id} accountId={liveAccount.id} order={editOrder} onDone={data.refresh} onClose={() => setEditing(null)} />}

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