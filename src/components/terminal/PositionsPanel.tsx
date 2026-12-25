"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, Plus, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { cancelAllOrders, cancelOrder, closeAllPositions, closePosition, errorText, isLive, useRisk, type ApiFill, type ApiFunding, type ApiOrder, type ApiPosition, type LiveAccount } from "./tradingApi";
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
import { PositionColumnsDialog, useConfirm, useTradingPrefs } from "./TradingPrefs";
import { CloseAllDialog, ClosePositionDialog } from "./ClosePositionDialog";
import { ShareTradeDialog, type ShareTrade } from "./ShareTradeDialog";

type Column = { label: string; className?: string; header?: ReactNode };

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
  "Positions": ["No open positions", "Your open positions will appear here."],
  "Open orders": ["No open orders", "Your open orders will appear here."],
  "Trade history": ["No trades yet", "Your filled trades will appear here."],
  "Order history": ["No orders yet", "Your past orders will appear here."],
  "Funding history": ["No funding payments", "Funding paid or received on your positions will appear here."],
};

/** Real account data (backend). `null` keeps the demo tables. */
export type PanelData = { positions: ApiPosition[]; orders: ApiOrder[]; fills: ApiFill[]; history: ApiOrder[]; funding: ApiFunding[]; refresh: () => void };

/** "2026-12-09T15:25:59.123Z" -> "09 Dec, 15:25:59" (UTC). */
const utc = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${String(d.getUTCDate()).padStart(2, "0")} ${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })}, ${d.toISOString().slice(11, 19)}`;
};
const ORDER_TYPE: Record<ApiOrder["type"], string> = { MARKET: "Market", LIMIT: "Limit", STOP_MARKET: "Stop market", STOP_LIMIT: "Stop limit", TAKE_PROFIT: "Take profit", STOP_LOSS: "Stop loss" };
const sideOf = (s: "BUY" | "SELL"): Side => (s === "BUY" ? "Buy" : "Sell");
/** Final status from the committed lifecycle: an expired order is stored as CANCELED + lifecycle EXPIRED. */
const finalStatus = (o: ApiOrder) =>
  o.status === "FILLED" ? "Filled" : o.status === "REJECTED" ? "Rejected" : o.status === "CANCELED" ? (o.lifecycle === "EXPIRED" || o.cancelReason === "EXPIRED" ? "Expired" : "Cancelled") : o.status === "PARTIALLY_FILLED" ? "Partial" : "Open";

type Editing = { kind: "position"; symbol: string } | { kind: "order"; id: string } | null;
type Live = { data: PanelData; symbol: string | null; closing: string | null; onClose: (symbol: string) => void; onCloseAll: () => void; canceling: string | null; onCancel: (orderId: string) => void; onEdit: (e: Editing) => void; riskRoom: number | null; onShare: (f: ApiFill) => void; onSharePosition: (p: ApiPosition, returnPct: number) => void };

/**
 * Price at which this position alone would use up the account's remaining loss room (equity down to the loss-limit floor),
 * other prices unchanged. An estimate shown on request; the backend enforces the limit on account equity.
 */
function lossLimitPrice(p: ApiPosition, room: number | null): string {
  const size = Number(p.size);
  const mark = Number(p.markPrice);
  if (room === null || !(size > 0) || !(mark > 0)) return "—";
  const price = p.side === "LONG" ? mark - room / size : mark + room / size;
  return price > 0 ? fmtNum(price) : "—";
}

function liveTable(tab: PositionTab, { data, symbol, closing, onClose, onCloseAll, canceling, onCancel, onEdit, riskRoom, onShare, onSharePosition }: Live): { columns: Column[]; rows: ReactNode[][] } {
  const keep = <T extends { symbol: string }>(rows: T[]) => (symbol ? rows.filter((r) => r.symbol === symbol) : rows);
  const typeOfOrder = new Map(data.history.map((o) => [o.id, ORDER_TYPE[o.type]]));
  switch (tab) {
    case "Positions": {
      const rows = keep(data.positions);
      return {
        columns: [
          ...["Market", "Side", "Size", "Position value", "Entry price", "Mark price", "Est. liq. price", "Loss-limit price", "Unrealized P&L", "Margin", "TP / SL"].map((label) => ({ label })),
          {
            label: "Close all",
            header:
              rows.length > 0 ? (
                <button type="button" onClick={onCloseAll} className="text-white/70 hover:text-trade-short">
                  Close all
                </button>
              ) : (
                "Close all"
              ),
          },
        ],
        rows: rows.map((p) => {
          const exits = data.orders.filter((o) => o.symbol === p.symbol && (o.type === "TAKE_PROFIT" || o.type === "STOP_LOSS") && o.triggerPrice);
          // Several legs per kind are allowed (partial TP / SL): show the one nearest the mark, plus how many more
          const nearest = (type: ApiOrder["type"]) => exits.filter((o) => o.type === type).sort((a, b) => Math.abs(Number(a.triggerPrice) - Number(p.markPrice)) - Math.abs(Number(b.triggerPrice) - Number(p.markPrice)));
          const tps = nearest("TAKE_PROFIT");
          const sls = nearest("STOP_LOSS");
          const tp = tps[0];
          const sl = sls[0];
          const more = (n: number) => (n > 1 ? ` +${n - 1}` : "");
          const part = (o: ApiOrder) => (o.closePosition ? "" : ` · ${+((Number(o.size) - Number(o.filledSize)) / Number(p.size) * 100).toFixed(0)}%`);
          const pnl = Number(p.unrealizedPnl);
          const margin = Number(p.margin);
          const roe = margin > 0 ? (pnl / margin) * 100 : 0;
          const long = p.side === "LONG";
          return [
            <MarketCell key="m" symbol={p.symbol} />,
            <span key="s" className={cn("px-[8px] py-[4px] text-[12px]", long ? "bg-trade-long/15 text-trade-long" : "bg-trade-short/15 text-trade-short")}>
              {long ? "Long" : "Short"} {p.leverage}×
            </span>,
            fmtNum(Number(p.size), 5),
            fmtUsd(Number(p.notional)),
            fmtNum(Number(p.entryPrice)),
            fmtNum(Number(p.markPrice)),
            // Cross margin: an approximate estimate from the backend, "—" when it cannot be trusted
            p.liquidationPrice ? fmtNum(Number(p.liquidationPrice)) : "—",
            lossLimitPrice(p, riskRoom),
            <span key="p" className="flex flex-col leading-[1.3]">
              <span className="flex items-center gap-[6px]">
                <span className={pnl < 0 ? "text-trade-short" : pnl > 0 ? "text-trade-long" : "text-white"}>{fmtUsd(pnl)}</span>
                <button type="button" onClick={() => onSharePosition(p, roe)} aria-label={`Share ${p.symbol} position`} className="text-white/50 hover:text-white">
                  <Download aria-hidden className="h-[14px] w-[14px]" strokeWidth={1.5} />
                </button>
              </span>
              <span className="text-[11px] text-white/50">
                {roe >= 0 ? "+" : ""}
                {roe.toFixed(2)}%
              </span>
            </span>,
            <span key="mg" className="flex flex-col leading-[1.3]">
              <span>{fmtUsd(margin)}</span>
              <span className="text-[11px] text-white/50">Cross</span>
            </span>,
            tp || sl ? (
              <span key="tpsl" className="flex items-center gap-[10px] text-[12px]">
                <span className="flex flex-col leading-[1.3]">
                  {tp && <span className="text-trade-long">TP {fmtNum(Number(tp.triggerPrice))}{part(tp)}{tp.exitExecution === "LIMIT" ? " · limit" : ""}{more(tps.length)}</span>}
                  {sl && <span className="text-trade-short">SL {fmtNum(Number(sl.triggerPrice))}{part(sl)}{sl.exitExecution === "LIMIT" ? " · limit" : ""}{more(sls.length)}</span>}
                </span>
                <button type="button" onClick={() => onEdit({ kind: "position", symbol: p.symbol })} className="text-gold-accent hover:underline" aria-label={`Edit TP / SL for ${p.symbol}`}>
                  Edit
                </button>
              </span>
            ) : (
              <button
                key="tpsl"
                type="button"
                onClick={() => onEdit({ kind: "position", symbol: p.symbol })}
                aria-label={`Add TP / SL for ${p.symbol}`}
                className="flex items-center gap-[4px] border border-gold-accent/30 px-[8px] py-[4px] text-[12px] text-gold-accent hover:bg-gold-accent/10"
              >
                <Plus aria-hidden className="h-[12px] w-[12px]" /> TP / SL
              </button>
            ),
            <button key="a" type="button" disabled={closing === p.symbol} onClick={() => onClose(p.symbol)} className="h-[34px] bg-white/[0.06] px-[16px] text-[12px] text-white hover:bg-white/10 disabled:opacity-50">
              {closing === p.symbol ? "Closing…" : "Close"}
            </button>,
          ];
        }),
      };
    }
    case "Open orders":
      return {
        columns: ["Market", "Side", "Size", "Time (UTC)", "Type", "Price", "Trigger", "TP / SL", "Reduce only", "Status", "Actions"].map((label) => ({ label })),
        rows: keep(data.orders).map((o) => [
          <MarketCell key="m" symbol={o.symbol} />,
          <SideCell key="s" side={sideOf(o.side)} />,
          fmtNum(Number(o.effectiveSize ?? Number(o.size) - Number(o.filledSize)), 5),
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
              <button type="button" onClick={() => onShare(f)} aria-label="Share trade" className="text-white/70 hover:text-white">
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
    case "Positions":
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
  const [tab, setTab] = useState<PositionTab>("Positions");
  const [currentOnly, setCurrentOnly] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const tableRef = useRef<HTMLDivElement>(null);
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
  // Close opens the "how much" popup; the popup sends the size (undefined = the whole position) and shows any error itself.
  const [closeTarget, setCloseTarget] = useState<ApiPosition | null>(null);
  // Card data is a snapshot taken on click, so live updates do not redraw the card while it is open
  const [shareTrade, setShareTrade] = useState<ShareTrade | null>(null);
  const accountLabel = account?.details ?? "Perpeye";
  const shareFill = (f: ApiFill) => setShareTrade({ symbol: f.symbol, side: f.side, price: Number(f.price), size: Number(f.size), fee: Number(f.fee), realizedPnl: Number(f.realizedPnl), createdAt: f.createdAt, accountLabel });
  const sharePosition = (p: ApiPosition, returnPct: number) =>
    setShareTrade({
      symbol: p.symbol,
      side: p.side === "LONG" ? "BUY" : "SELL",
      price: Number(p.entryPrice),
      size: Number(p.size),
      fee: 0,
      realizedPnl: 0,
      createdAt: p.openedAt ?? new Date().toISOString(),
      accountLabel,
      open: { mark: Number(p.markPrice), unrealizedPnl: Number(p.unrealizedPnl), returnPct },
    });
  const onClose = async (sym: string, size?: string) => {
    if (!liveAccount) return;
    setClosing(sym);
    setNotice(null);
    try {
      await closePosition(liveAccount.id, sym, size);
      data?.refresh();
    } catch (e) {
      throw new Error(errorText(e));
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
        body: o ? `${o.side === "BUY" ? "Buy" : "Sell"} ${fmtNum(Number(o.effectiveSize ?? Number(o.size) - Number(o.filledSize)), 5)} ${o.symbol} · ${ORDER_TYPE[o.type]}${o.limitPrice ? ` @ ${fmtNum(Number(o.limitPrice))}` : ""}${o.triggerPrice ? `, trigger ${fmtNum(Number(o.triggerPrice))}` : ""}${o.type === "TAKE_PROFIT" || o.type === "STOP_LOSS" ? ". This removes protection from the position." : ""}` : "The order will be removed.",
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
  const [closeAllOpen, setCloseAllOpen] = useState(false);
  // Runs from the Close all popup; returns the positions that did not close (shown in the popup), or null
  const runCloseAll = async (): Promise<string | null> => {
    if (!liveAccount) return null;
    setNotice(null);
    try {
      const res = await closeAllPositions(liveAccount.id);
      const failed = res.results.filter((r) => r.error);
      data?.refresh();
      return failed.length ? `Not closed: ${failed.map((f) => `${f.symbol} (${f.error?.message})`).join("; ")}` : null;
    } catch (e) {
      return errorText(e);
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
  const risk = useRisk(liveAccount?.id ?? null).data;
  const riskRoom = risk?.riskRoom != null && Number.isFinite(Number(risk.riskRoom)) ? Number(risk.riskRoom) : null;
  // Positions tab on phones / tablets: cards (null = no live positions, so the table and its empty state show)
  const shownPositions = data ? (currentOnly && current ? data.positions.filter((p) => p.symbol === current.symbol) : data.positions) : [];
  const cardPositions = tab === "Positions" && shownPositions.length > 0 ? shownPositions : null;
  const built = data ? liveTable(tab, { data, symbol: currentOnly ? (current?.symbol ?? null) : null, closing, onClose: (sym) => setCloseTarget(data.positions.find((p) => p.symbol === sym) ?? null), onCloseAll: () => setCloseAllOpen(true), canceling, onCancel: (id) => void onCancelOne(id), onEdit: setEditing, riskRoom, onShare: shareFill, onSharePosition: sharePosition }) : tableFor(tab);
  // Optional Positions columns from the gear popup
  const hidden = new Set(tab === "Positions" ? [!prefs.colValue && "Position value", !prefs.colMargin && "Margin", !prefs.colLossLimit && "Loss-limit price"].filter(Boolean) : []);
  const keepCol = built.columns.map((c) => !hidden.has(c.label));
  const columns = built.columns.filter((_, i) => keepCol[i]);
  const rows = built.rows.map((r) => r.filter((_, i) => keepCol[i]));
  // The edited row can disappear (filled, cancelled, closed): the editor then closes itself
  const editPos = editing?.kind === "position" ? data?.positions.find((p) => p.symbol === editing.symbol) : undefined;
  const editOrder = editing?.kind === "order" ? data?.orders.find((o) => o.id === editing.id) : undefined;
  const hasOpenOrders = data ? data.orders.length > 0 : openOrders.length > 0;
  const [emptyTitle, emptyText] = EMPTY[tab];
  // Download: the table exactly as shown (header + rows), one CSV line per row
  const downloadCsv = () => {
    const el = tableRef.current;
    if (!el) return;
    const q = (v: string) => `"${v.replace(/\s+/g, " ").trim().replace(/"/g, '""')}"`;
    const lines = [...el.querySelectorAll('[role="row"]')].map((r) => [...r.children].map((c) => q((c as HTMLElement).innerText)).join(","));
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tab.toLowerCase().replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const grid = { gridTemplateColumns: `repeat(${columns.length}, minmax(max-content, 1fr))` };

  return (
    <section aria-label="Positions and history" className="flex flex-col bg-gold-accent/[0.09]">
      {confirmDialog}
      {liveAccount && data && (
        <CloseAllDialog
          open={closeAllOpen}
          accountId={liveAccount.id}
          positions={data.positions} // the API closes every position on the account, whatever the market filter
          fills={data.fills}
          funding={data.funding}
          onClose={() => setCloseAllOpen(false)}
          onConfirm={runCloseAll}
        />
      )}
      <ClosePositionDialog position={closeTarget} onClose={() => setCloseTarget(null)} onConfirm={(size) => onClose(closeTarget!.symbol, size)} />
      <PositionColumnsDialog open={prefsOpen} onClose={() => setPrefsOpen(false)} />
      <ShareTradeDialog
        trade={shareTrade}
        onClose={() => setShareTrade(null)}
      />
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
              {t === "Positions" && data && data.positions.length > 0 && <sup className="ml-[3px] text-[10px] text-gold-accent">{data.positions.length}</sup>}
            </button>
          ))}
        </div>
        <div className="hidden shrink-0 items-center gap-[16px] pr-[13px] md:flex">
          <Checkbox checked={currentOnly} onChange={setCurrentOnly} label={`${current?.symbol ?? "BTC"} only`} size="text-[10px]" />
          {tab === "Open orders" && hasOpenOrders && (
            <button type="button" onClick={() => void onCancelAll()} className="text-[10px] text-trade-short">
              Cancel all
            </button>
          )}
          <button type="button" onClick={() => setPrefsOpen(true)} aria-label="Position columns" aria-haspopup="dialog" className="text-white/70 hover:text-white">
            <SlidersHorizontal className="h-[16px] w-[16px]" />
          </button>
          <button type="button" onClick={downloadCsv} disabled={rows.length === 0} aria-label={`Download ${tab} as CSV`} className="text-white/70 hover:text-white disabled:opacity-30">
            <Download className="h-[16px] w-[16px]" />
          </button>
        </div>
      </div>

      {notice && (
        <p role="alert" className="px-[21px] py-[8px] text-[12px] text-trade-short">
          {notice}
        </p>
      )}
      {liveAccount && data && editPos && tab === "Positions" && (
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
      {/* Phones / tablets: open positions as cards instead of the wide table */}
      {cardPositions && (
        <div className="flex flex-col gap-[10px] p-[10px] lg:hidden">
          <div className="flex justify-end">
            <button type="button" onClick={() => setCloseAllOpen(true)} className="text-[12px] text-white/60 hover:text-trade-short">
              Close all
            </button>
          </div>
          {cardPositions.map((p) => {
            const pnl = Number(p.unrealizedPnl);
            const margin = Number(p.margin);
            const roe = margin > 0 ? (pnl / margin) * 100 : 0;
            const long = p.side === "LONG";
            const exits = data!.orders.filter((o) => o.symbol === p.symbol && (o.type === "TAKE_PROFIT" || o.type === "STOP_LOSS") && o.triggerPrice);
            return (
              <article key={p.id} aria-label={`${p.symbol} position`} className="border border-white/[0.06] bg-black/20 p-[14px]">
                <div className="flex items-center gap-[10px]">
                  <MarketCell symbol={p.symbol} />
                  <span className={cn("px-[8px] py-[4px] text-[12px]", long ? "bg-trade-long/15 text-trade-long" : "bg-trade-short/15 text-trade-short")}>
                    {long ? "Long" : "Short"} {p.leverage}×
                  </span>
                </div>
                <p className="mt-[14px] text-[12px] text-white/50">Unrealized P&amp;L</p>
                <div className="mt-[4px] flex items-baseline gap-[8px]">
                  <span className={cn("text-[26px] leading-none", pnl < 0 ? "text-trade-short" : pnl > 0 ? "text-trade-long" : "text-white")}>{fmtUsd(pnl)}</span>
                  <span className={cn("text-[12px]", roe < 0 ? "text-trade-short" : "text-trade-long")}>
                    {roe >= 0 ? "+" : ""}
                    {roe.toFixed(2)}%
                  </span>
                  <button type="button" onClick={() => sharePosition(p, roe)} aria-label={`Share ${p.symbol} position`} className="text-white/50 hover:text-white">
                    <Download aria-hidden className="h-[16px] w-[16px]" strokeWidth={1.5} />
                  </button>
                </div>
                <dl className="mt-[14px] grid grid-cols-3 gap-[8px] text-[12px]">
                  {[
                    ["Entry", fmtNum(Number(p.entryPrice))],
                    ["Mark", fmtNum(Number(p.markPrice))],
                    ["Est. liquidation", p.liquidationPrice ? fmtNum(Number(p.liquidationPrice)) : "—"],
                    ["Size", fmtNum(Number(p.size), 5)],
                    ["Value", fmtUsd(Number(p.notional))],
                    ["Margin", fmtUsd(margin)],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-white/50">{k}</dt>
                      <dd className="mt-[2px] text-white">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-[14px] grid grid-cols-2 gap-[8px]">
                  <button type="button" onClick={() => setEditing({ kind: "position", symbol: p.symbol })} className="flex h-[46px] flex-col items-center justify-center border border-white/10 text-[13px] text-white hover:bg-white/[0.04]">
                    TP / SL
                    <span className="text-[11px] text-gold-accent">{exits.length ? `${exits.length} active` : "Add protection"}</span>
                  </button>
                  <button type="button" disabled={closing === p.symbol} onClick={() => setCloseTarget(p)} className="h-[46px] bg-white/[0.06] text-[13px] text-white hover:bg-white/10 disabled:opacity-50">
                    {closing === p.symbol ? "Closing…" : "Close position"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {/* Header + 4 rows (44 + 4 x 57.5 px), the rest scrolls under the pinned header */}
      <div className={cn("flex h-[274px] min-h-0 flex-none flex-col overflow-auto", cardPositions && "max-lg:hidden")}>
        <div ref={tableRef} role="table" aria-label={tab} className="grid min-w-full" style={grid}>
          <div role="row" className="contents">
            {columns.map((c, j) => (
              <span
                key={c.label}
                role="columnheader"
                className={cn(
                  // Solid colour (gold 15% over the panel) so rows scrolling under the pinned header don't show through
                  "sticky top-0 z-10 flex h-[44px] items-center whitespace-nowrap border-b-[0.7px] border-gold-accent/10 [background:linear-gradient(rgb(var(--accent)/0.15),rgb(var(--accent)/0.15)),linear-gradient(rgb(var(--accent)/0.09),rgb(var(--accent)/0.09)),#0F0F0F] pr-[16px] text-[12px] text-white/50",
                  j === 0 && "pl-[21px]",
                  j === columns.length - 1 && "justify-end pr-[21px]",
                  c.className,
                )}
              >
                {c.header ?? c.label}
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
          <div className="flex flex-1 flex-col items-center justify-center gap-[10px] py-[40px] text-center">
            <p className="text-[18px] leading-none text-white">{emptyTitle}</p>
            <p className="text-[12px] leading-none text-white/50">{emptyText}</p>
          </div>
        )}
      </div>
    </section>
  );
}