"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowDownRight, ArrowUpRight, ChevronDown, ChevronUp, Info, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dropdown } from "@/components/ui/Dropdown";
import { fmtNum, fmtPrice, fmtUsd, shortSym, type Market, type TerminalAccount } from "./data";
import { LeverageDialog } from "./LeverageDialog";
import { MarginModeDialog } from "./MarginModeDialog";
import { ApiError } from "@/lib/api";
import { LIMIT_EXPIRIES, decimalsOf, errorText, floorToStep, isLive, placeOrder, useMarketRules, useOrderPreview, type Bracket, type BracketLeg, type LimitExpiry, type LiveAccount, type PreviewBody } from "./tradingApi";
import { Checkbox, Segmented } from "./ui";
import { useHotkey } from "./hotkeys";
import { TradingPrefsDialog, useConfirm, useMask, useTradingPrefs } from "./TradingPrefs";

const PCTS = ["25%", "50%", "75%", "100%", "Max"] as const;
type Tab = "Market" | "Limit" | "Stop";
/** Kinds under the Stop tab dropdown (Figma: Market | Limit | Stop ▾). */
const STOP_KINDS = ["Stop Market", "Stop Limit"] as const;
type StopKind = (typeof STOP_KINDS)[number];
type Side = "long" | "short";
type Unit = "base" | "USD";

const field = "flex h-[48px] items-center gap-[8px] bg-gold-accent/10 px-[12px]";
const darkField = "flex h-[48px] items-center gap-[8px] bg-[rgba(15,15,15,0.5)] px-[12px]";
const input = "min-w-0 flex-1 bg-transparent text-[16px] text-white outline-none placeholder:text-white/30";
const decimal = /^\d*\.?\d*$/;

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-[8px] text-[12px] leading-none">
    <span className="text-white/50">{label}</span>
    <span className="text-right text-white">{children}</span>
  </div>
);

/** Small gold-tinted select (Figma "Limit ▾" / "USDC ▾" chips). */
function MiniSelect<T extends string>({ value, options, onChange, label, className }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string; className?: string }) {
  return (
    <Dropdown
      value={value}
      options={options.map((o) => ({ value: o, label: o }))}
      onChange={onChange}
      label={label}
      className={className}
      buttonClassName="pl-[7px] pr-[5px] text-[12px]"
      chevronClassName="h-[11px] w-[11px] text-white"
    />
  );
}

type TriggerKind = "Take profit" | "Stop loss";
type Exec = "Limit" | "Market";
type TriggerUnit = "USDC" | "%";
type TriggerState = { exec: Exec; unit: TriggerUnit; value: string; limit: string };
const emptyTrigger: TriggerState = { exec: "Limit", unit: "USDC", value: "", limit: "" };

/** Trigger price from the input: a price, or a % move from entry (up for TP on longs, down for SL on longs; mirrored for shorts). */
function triggerPrice(t: TriggerState, kind: TriggerKind, side: Side, entry: number) {
  const v = Number(t.value);
  if (!(v > 0)) return null;
  if (t.unit === "USDC") return v;
  const up = (kind === "Take profit") === (side === "long");
  return entry * (1 + ((up ? 1 : -1) * v) / 100);
}

/** One bracket leg from the TP / SL inputs; null when empty. A Limit exit is never turned into a Market one. */
function bracketLeg(t: TriggerState, kind: TriggerKind, side: Side, entry: number, tick: number): BracketLeg | { error: string } | null {
  const trig = triggerPrice(t, kind, side, entry);
  if (!trig) return null;
  const round = (v: number) => (tick > 0 ? (Math.round(v / tick) * tick).toFixed(decimalsOf(tick)) : String(+v.toFixed(8)));
  if (t.exec === "Market") return { type: "MARKET", trigger: round(trig) };
  if (!(Number(t.limit) > 0)) return { error: `${kind}: enter the limit price of the limit exit.` };
  return { type: "LIMIT", trigger: round(trig), limit: t.limit };
}

/** Figma TP / SL block: order type, trigger (USDC or %), est. P&L, and the limit price when the exit is a limit order. */
function TriggerField({ kind, state, onChange, side, entry, sizeBase }: { kind: TriggerKind; state: TriggerState; onChange: (s: TriggerState) => void; side: Side; entry: number; sizeBase: number }) {
  const price = triggerPrice(state, kind, side, entry);
  const pnl = price && sizeBase > 0 ? (price - entry) * sizeBase * (side === "long" ? 1 : -1) : null;
  const id = kind === "Take profit" ? "tp" : "sl";
  // Closing a long sells; closing a short buys.
  const limitLabel = side === "long" ? "Minimum sell price" : "Maximum buy price";

  return (
    <div className="flex flex-col gap-[12px]">
      <div className="flex items-center gap-[10px] text-[12px] leading-none text-white/50">
        <span>{kind}</span>
        <MiniSelect value={state.exec} options={["Limit", "Market"] as const} onChange={(exec) => onChange({ ...state, exec })} label={`${kind} order type`} className="h-[22px] bg-gold-accent/[0.27]" />
        <span className="ml-auto">
          Est. P&amp;L{" "}
          {pnl === null ? "—" : <span className={pnl >= 0 ? "text-trade-long" : "text-trade-short"}>{fmtUsd(pnl)}</span>}
        </span>
      </div>
      <div className={darkField}>
        <label htmlFor={`${id}-trigger`} className="shrink-0 text-[12px] text-white">
          Trigger
        </label>
        <input
          id={`${id}-trigger`}
          inputMode="decimal"
          value={state.value}
          onChange={(e) => decimal.test(e.target.value) && onChange({ ...state, value: e.target.value })}
          placeholder="Enter price"
          className={cn(input, "text-center")}
        />
        <MiniSelect value={state.unit} options={["USDC", "%"] as const} onChange={(unit) => onChange({ ...state, unit })} label={`${kind} trigger unit`} className="h-[31px] w-[66px] bg-gold-accent/10" />
      </div>
      {state.exec === "Limit" && (
        <div>
          <label htmlFor={`${id}-limit`} className="text-[12px] leading-none text-white/50">
            {limitLabel}
          </label>
          <div className={cn(darkField, "mt-[12px]")}>
            <input
              id={`${id}-limit`}
              inputMode="decimal"
              value={state.limit}
              onChange={(e) => decimal.test(e.target.value) && onChange({ ...state, limit: e.target.value })}
              placeholder="Limit price"
              className={input}
            />
            <span className="text-[12px] text-white/50">USDC</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Room to a loss limit: what can still be lost ("left", never below 0), or how far equity is past the limit (signed distance). */
/** Figma account-summary bar: muted label, "used / limit" on the right (used in the bar colour), thick bar on a tinted track. */
function Meter({ title, used, limit, usedClass, pct, fill, track }: { title: string; used: string; limit: string; usedClass: string; pct: number; fill: string; track: string }) {
  const v = Math.min(100, Math.max(0, pct));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-[8px] text-[13px]">
        <span className="text-white/60">{title}</span>
        <span>
          <span className={usedClass}>{used}</span>
          <span className="text-white/60"> / </span>
          <span className="text-white">{limit}</span>
        </span>
      </div>
      <div className={cn("mt-[10px] h-[16px] w-full", track)} role="progressbar" aria-label={`${title}: ${used} of ${limit}`} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn("h-full", fill)} style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}

/** Figma order entry panel (right column) incl. TP / SL and Account Health. */
export function OrderForm({
  account,
  market,
  onChanged,
  pickedPrice = null,
  pickedSide = null,
}: {
  account: TerminalAccount | LiveAccount;
  market: Market;
  onChanged?: () => void;
  /** Price clicked in the order book: becomes the limit price. */
  pickedPrice?: { price: number; n: number; symbol: string; size?: number } | null;
  /** Long / Short tapped outside the form (mobile quick buttons): selects that side. */
  pickedSide?: { side: Side; n: number } | null;
}) {
  const [tab, setTab] = useState<Tab>("Market");
  const [kind, setKind] = useState<StopKind>("Stop Market");
  const [kindMenu, setKindMenu] = useState(false);
  const [triggerText, setTriggerText] = useState("");
  // Default leverage 10x, capped by the market / plan maximum below (the pick must not read the placeholder market, whose maximum is 1 until prices load).
  const [levPick, setLevPick] = useState<number>(10);
  const [planCap, setPlanCap] = useState<number | null>(null);
  const [expiry, setExpiry] = useState<LimitExpiry>("GTC");
  const [postOnly, setPostOnly] = useState(false);
  const [leverageOpen, setLeverageOpen] = useState(false);
  const [marginOpen, setMarginOpen] = useState(false);
  const [side, setSide] = useState<Side>(pickedSide?.side ?? "long");
  const handledSide = useRef(pickedSide?.n ?? 0);
  useEffect(() => {
    if (!pickedSide || pickedSide.n === handledSide.current) return;
    handledSide.current = pickedSide.n;
    setSide(pickedSide.side);
  }, [pickedSide]);
  useHotkey("b", () => setSide("long"));
  useHotkey("s", () => setSide("short"));
  const [unit, setUnit] = useState<Unit>("base");
  const [sizeText, setSizeText] = useState("");
  const [limitText, setLimitText] = useState("");
  const [pct, setPct] = useState(0);
  const [tpsl, setTpsl] = useState(false);
  const [tp, setTp] = useState<TriggerState>(emptyTrigger);
  const [sl, setSl] = useState<TriggerState>(emptyTrigger);
  const [reduceOnly, setReduceOnly] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [placed, setPlaced] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefs] = useTradingPrefs();
  const mask = useMask();
  const { ask, dialog: confirmDialog } = useConfirm();
  // Size picked as a share of capacity (25 / 50 / 75 / 100 / slider): it follows capacity changes, a typed size does not
  const [preset, setPreset] = useState<number | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const live = isLive(account) ? account : null;
  const rules = useMarketRules(market.symbol);

  const sym = market.symbol;
  const units = [sym, "USDC"];
  const plain = tab === "Limit";
  const needsLimit = plain || (tab === "Stop" && kind === "Stop Limit");
  const needsTrigger = tab === "Stop";
  const orderType = tab === "Market" ? "MARKET" : plain ? "LIMIT" : kind === "Stop Limit" ? "STOP_LIMIT" : "STOP_MARKET";
  const price = needsLimit && Number(limitText) > 0 ? Number(limitText) : needsTrigger && Number(triggerText) > 0 ? Number(triggerText) : market.markPrice;
  // Highest leverage this account may use here: the lower of the market maximum and the plan maximum (the server tells the plan maximum).
  const levCap = Math.min(market.maxLeverage, planCap ?? Infinity);
  const leverage = Math.max(1, Math.min(levPick, levCap));
  const sizeBase = Math.max(0, unit === "base" ? Number(sizeText) || 0 : (Number(sizeText) || 0) / price);
  const heldHere = live?.positions.find((p) => p.symbol === sym);
  // Size that closes (part of) the open position when the order goes the other way.
  const oppositeHeld = heldHere && (heldHere.side === "LONG") !== (side === "long") ? Number(heldHere.size) : 0;

  // Server preview of the ticket (real fee, margin, maximum size, the first rule that would refuse the order).
  // With no size typed yet, a minimum-value probe is sent: the limits it reports do not depend on the size.
  const entryReady = (!needsLimit || Number(limitText) > 0) && (!needsTrigger || Number(triggerText) > 0);
  const prices = { limitPrice: needsLimit ? limitText : undefined, triggerPrice: needsTrigger ? triggerText : undefined };
  // TP / SL go WITH the entry (validated together: an invalid setup refuses the whole order), armed once the entry fills.
  // They can only be attached to an order that opens a position; an open position gets its TP / SL in the Positions panel.
  const bracketAllowed = !reduceOnly && oppositeHeld === 0;
  const legs = tpsl && bracketAllowed ? ([["takeProfit", bracketLeg(tp, "Take profit", side, price, rules?.priceTick ?? 0)], ["stopLoss", bracketLeg(sl, "Stop loss", side, price, rules?.priceTick ?? 0)]] as const) : [];
  const bracketError = legs.map(([, l]) => (l && "error" in l ? l.error : null)).find(Boolean) ?? null;
  const bracket: Bracket | undefined = !bracketError && legs.some(([, l]) => l) ? Object.fromEntries(legs.filter(([, l]) => l)) : undefined;
  const previewBody: PreviewBody | null =
    live && rules && entryReady
      ? sizeBase > 0
        ? { symbol: sym, side: side === "long" ? "BUY" : "SELL", type: orderType, size: floorToStep(sizeBase, rules.sizeStep), leverage, ...prices, reduceOnly, postOnly: plain && postOnly, bracket }
        : { symbol: sym, side: side === "long" ? "BUY" : "SELL", type: orderType, notionalUsd: String(Math.max(rules.minNotionalUsd, 10)), leverage, ...prices, reduceOnly: false }
      : null;
  const preview = useOrderPreview(live?.id ?? null, previewBody, previewNonce);
  const sized = sizeBase > 0;
  useEffect(() => {
    if (preview?.maxLeverage) setPlanCap(preview.maxLeverage);
  }, [preview?.maxLeverage]);

  // Capacity: the server maximum for a NEW entry (margin, exposure cap, position cap, liquidity guard), plus what the opposite position closes.
  // The nested capacity is the ACTIONABLE one (0 on a breached / locked / unverified account); the legacy maxNotionalUsd is theoretical.
  // It is kept between previews; until the server reports one (first load, paused feed) the local margin estimate sizes the ticket.
  const capKey = `${live?.id}|${sym}|${side}|${leverage}|${orderType}|${limitText}|${triggerText}`;
  const [serverCap, setServerCap] = useState<{ key: string; qty: number; usd: number; version?: number; maxQty: string } | null>(null);
  useEffect(() => {
    if (preview?.capacity) setServerCap({ key: capKey, qty: Number(preview.capacity.maxQty), usd: Number(preview.capacity.maxNotionalUsd), version: preview.accountVersion, maxQty: preview.capacity.maxQty });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview]);
  const cap = serverCap?.key === capKey ? serverCap : null;
  const localCapacity = (account.availableMargin * leverage) / price;
  const capacity = account.breached ? 0 : reduceOnly ? oppositeHeld : oppositeHeld + (cap ? cap.qty : localCapacity);
  const value = sizeBase * price;
  const margin = value / leverage;
  const fee = value * market.takerFee;
  const liq = sizeBase > 0 ? price * (side === "long" ? 1 - 1 / leverage : 1 + 1 / leverage) : null;
  const tooBig = sizeBase > capacity + 1e-9;
  // Reduce-only: the position size is the limit (never a liquidity message for it)
  const reduceIssue =
    reduceOnly && sizeBase > 0
      ? oppositeHeld === 0
        ? `There is no open ${sym} ${side === "long" ? "short" : "long"} position to reduce.`
        : sizeBase > oppositeHeld + 1e-9
          ? `Reduce-only size is larger than your ${fmtNum(oppositeHeld, 5)} ${sym} position.`
          : null
      : null;
  const digits = live && rules ? decimalsOf(rules.sizeStep) : price < 10 ? 2 : 5;

  const rejection = sized && preview?.status === "BLOCKED" ? preview.rejection : null;
  const serverBlock = rejection ? (rejection.code === "INVALID_TP_SL" ? errorText(new ApiError(rejection.message, 422, rejection.code, undefined, rejection.details)) : rejection.message) : null;
  const feedPaused = preview?.feedStatus === "PAUSED";
  const shownValue = sized && preview?.notionalUsd ? Number(preview.notionalUsd) : value;
  const shownMargin = sized && preview?.initialMargin ? Number(preview.initialMargin) : margin;
  const shownFee = sized && preview?.estimatedFee ? Number(preview.estimatedFee) : fee;
  const canSubmit = !account.breached && !live?.payoutLocked && !busy && !serverBlock && !feedPaused && sizeBase > 0 && !tooBig && !reduceIssue && !bracketError && entryReady;

  // Percent of capacity -> size (keeps the field in the selected unit).
  const applyPct = (p: number) => {
    setPct(p);
    setPreset(p > 0 ? p : null);
    const base = (capacity * p) / 100;
    setSizeText(p === 0 ? "" : unit === "base" ? base.toFixed(digits) : (base * price).toFixed(2));
  };
  const onSize = (t: string) => {
    if (!decimal.test(t)) return;
    setSizeText(t);
    setPreset(null);
    const base = unit === "base" ? Number(t) || 0 : (Number(t) || 0) / price;
    setPct(capacity > 0 ? Math.min(100, Math.round((base / capacity) * 100)) : 0);
  };
  const onUnit = (u: string) => {
    const next: Unit = u === "USDC" ? "USD" : "base";
    if (next === unit) return;
    setUnit(next);
    if (sizeBase > 0) setSizeText(next === "base" ? sizeBase.toFixed(digits) : (sizeBase * price).toFixed(2));
  };

  const submit = async () => {
    if (!canSubmit) return;
    const exits = tpsl ? [tp.value && "TP", sl.value && "SL"].filter(Boolean).join(" + ") : "";
    if (!live) {
      // Demo account (nobody signed in / backend unreachable): nothing is sent.
      setPlaced(`${side === "long" ? "Buy" : "Sell"} ${fmtNum(sizeBase, digits)} ${sym} ${tab === "Market" ? "at market" : plain ? `limit @ ${fmtPrice(price)}` : `${kind.toLowerCase()}, trigger ${fmtPrice(Number(triggerText))}`}${exits ? ` with ${exits}` : ""} (demo, not sent)`);
      applyPct(0);
      return;
    }
    setBusy(true);
    setPlaced(null);
    try {
      const size = floorToStep(sizeBase, rules?.sizeStep ?? 0);
      const res = await placeOrder(live.id, {
        symbol: sym,
        side: side === "long" ? "BUY" : "SELL",
        type: orderType,
        size,
        ...prices,
        leverage,
        reduceOnly,
        postOnly: plain && postOnly ? true : undefined,
        expiry: plain ? expiry : undefined,
        bracket,
        // A size taken from a capacity share is confirmed against that capacity: the server refuses instead of resizing it
        ...(preset && cap ? { expectedMaxQty: cap.maxQty, expectedAccountVersion: cap.version } : {}),
      });
      const filled = res.fills.length > 0;
      let msg = res.duplicate
        ? "This order was already submitted."
        : filled
          ? `${side === "long" ? "Bought" : "Sold"} ${size} ${sym} at ${fmtPrice(Number(res.fills[0].price))}`
          : needsTrigger
            ? `${kind} placed: ${side === "long" ? "buy" : "sell"} ${size} ${sym}, trigger ${fmtPrice(Number(triggerText))}`
            : `Limit order placed: ${side === "long" ? "buy" : "sell"} ${size} ${sym} @ ${fmtPrice(Number(limitText))}`;
      if (bracket) {
        const what = [bracket.takeProfit && `TP ${bracket.takeProfit.type === "LIMIT" ? "limit" : "market"}`, bracket.stopLoss && `SL ${bracket.stopLoss.type === "LIMIT" ? "limit" : "market"}`].filter(Boolean).join(" + ");
        msg += filled ? `, ${what} armed` : `. ${what} will arm when the entry fills`;
      }
      setPlaced(msg);
      applyPct(0);
      onChanged?.();
    } catch (e) {
      setPlaced(errorText(e));
      // Capacity / account moved: fetch a fresh preview; the trader reviews it and confirms again (nothing is resized silently)
      if (e instanceof ApiError && ["CAPACITY_CHANGED", "ORDER_CAPACITY_EXCEEDED", "ACCOUNT_VERSION_CHANGED"].includes(e.code ?? "")) setPreviewNonce((v) => v + 1);
    } finally {
      setBusy(false);
    }
  };

  // Preference "Confirm new orders": review side, size, price and protection first
  const confirmThenSubmit = async () => {
    if (!canSubmit) return;
    const what = tab === "Market" ? "Market" : plain ? `Limit @ ${fmtPrice(Number(limitText))}` : `${kind}, trigger ${fmtPrice(Number(triggerText))}${needsLimit ? `, limit ${fmtPrice(Number(limitText))}` : ""}`;
    const ok = await ask(
      {
        title: `${side === "long" ? "Buy / Long" : "Sell / Short"} ${sym}`,
        confirm: "Place order",
        body: (
          <dl className="grid grid-cols-[auto_1fr] gap-x-[16px] gap-y-[6px]">
            <dt className="text-white/50">Order</dt>
            <dd className="text-right text-white">{what}</dd>
            <dt className="text-white/50">Size</dt>
            <dd className="text-right text-white">
              {fmtNum(sizeBase, digits)} {sym} · {fmtUsd(shownValue)}
            </dd>
            <dt className="text-white/50">Leverage / margin</dt>
            <dd className="text-right text-white">
              {leverage}× · {fmtUsd(shownMargin)}
            </dd>
            <dt className="text-white/50">Est. fee</dt>
            <dd className="text-right text-white">{fmtUsd(shownFee, 4)}</dd>
            <dt className="text-white/50">TP / SL</dt>
            <dd className="text-right text-white">
              {bracket ? [bracket.takeProfit && `TP ${fmtPrice(Number(bracket.takeProfit.trigger))}${bracket.takeProfit.type === "LIMIT" ? " (limit)" : ""}`, bracket.stopLoss && `SL ${fmtPrice(Number(bracket.stopLoss.trigger))}${bracket.stopLoss.type === "LIMIT" ? " (limit)" : ""}`].filter(Boolean).join(" · ") : "None"}
            </dd>
            {reduceOnly && (
              <>
                <dt className="text-white/50">Reduce only</dt>
                <dd className="text-right text-white">Yes</dd>
              </>
            )}
          </dl>
        ),
      },
      !prefs.confirmOrders,
    );
    if (ok) await submit();
  };

  // Order book click -> limit price. A Stop Limit ticket takes it as its limit; Market / Stop Market switch to Limit.
  // Only clicks made after this form mounted count (it remounts on a market / account switch).
  const handledPick = useRef(pickedPrice?.n ?? 0);
  useEffect(() => {
    if (!pickedPrice || pickedPrice.n === handledPick.current || pickedPrice.symbol !== sym) return;
    handledPick.current = pickedPrice.n;
    if (!(tab === "Stop" && kind === "Stop Limit")) setTab("Limit");
    setLimitText(String(pickedPrice.price));
    // Preference "Use size when clicking the book": the row quantity becomes the order size
    if (prefs.bookSize && pickedPrice.size) {
      setUnit("base");
      setPreset(null);
      setSizeText(String(pickedPrice.size));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedPrice]);

  // A capacity share keeps tracking the latest actionable capacity, rounded down to the lot step
  useEffect(() => {
    if (preset === null) return;
    const base = (capacity * preset) / 100;
    const lot = rules?.sizeStep ? Number(floorToStep(base, rules.sizeStep)) : base;
    setSizeText(lot <= 0 ? "" : unit === "base" ? lot.toFixed(digits) : (lot * price).toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capacity, preset]);

  return (
    <section aria-label="Place order" className="flex flex-col bg-gold-accent/[0.09] pb-[20px]">
      {/* Order type tabs across the top of the panel (Figma: Market | Limit | Stop ▾); the Stop tab opens Stop Market / Stop Limit */}
      <div role="tablist" aria-label="Order type" className="relative grid grid-cols-3 bg-gold-accent/10">
        {(["Market", "Limit", "Stop"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            {...(t === "Stop" ? { "aria-haspopup": "menu" as const, "aria-expanded": kindMenu } : {})}
            onClick={() => {
              setTab(t);
              setKindMenu(t === "Stop" ? !kindMenu : false);
            }}
            className={cn("flex h-[42px] items-center justify-center gap-[4px] border-b text-[13px] transition-colors", tab === t ? "border-gold-accent text-gold-accent" : "border-white/[0.06] text-white/60 hover:text-white")}
          >
            {t}
            {t === "Stop" && <ChevronDown aria-hidden className="h-[12px] w-[12px]" />}
          </button>
        ))}
        {kindMenu && (
          <>
            <div aria-hidden className="fixed inset-0 z-20" onClick={() => setKindMenu(false)} />
            <div role="menu" aria-label="Stop order kind" onKeyDown={(e) => e.key === "Escape" && setKindMenu(false)} className="absolute right-0 top-[42px] z-30 flex w-1/2 flex-col border border-gold-accent/20 [background:linear-gradient(rgb(var(--accent,153_128_74)/0.11),rgb(var(--accent,153_128_74)/0.11)),#0F0F0F] py-[4px] shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
              {STOP_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="menuitemradio"
                  aria-checked={kind === k}
                  autoFocus={kind === k}
                  onClick={() => {
                    setKind(k);
                    setKindMenu(false);
                  }}
                  className={cn("px-[14px] py-[8px] text-left text-[13px] hover:bg-gold-accent/10", kind === k ? "text-gold-accent" : "text-white/80")}
                >
                  {k}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="flex flex-col gap-[14px] px-[16px] pt-[16px]">
        {/* Margin type + leverage; settings icon sits on the label row (Figma) */}
        <div className="grid grid-cols-[2fr_3fr] gap-x-[8px] gap-y-[6px]">
          <p className="self-end text-[12px] text-white/50">Margin type</p>
          <div className="flex items-end justify-between">
            <p className="text-[12px] text-white/50">Leverage</p>
            <button type="button" onClick={() => setPrefsOpen(true)} aria-label="Trading preferences" aria-haspopup="dialog" className="text-white/60 hover:text-white">
              <SlidersHorizontal aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </button>
          </div>
          <button type="button" onClick={() => setMarginOpen(true)} aria-haspopup="dialog" aria-label="Margin type: Cross" className="flex h-[38px] items-center justify-center bg-gold-accent/10 text-[13px] text-white hover:bg-gold-accent/15">
            Cross
          </button>
          <button type="button" onClick={() => setLeverageOpen(true)} aria-haspopup="dialog" aria-label={`Leverage ${leverage}×`} className="flex h-[38px] w-full items-center justify-between bg-gold-accent/10 px-[12px] text-[13px] text-white hover:bg-gold-accent/15">
            {leverage}× <ChevronDown aria-hidden className="h-[13px] w-[13px] text-white/50" />
          </button>
        </div>

        <div role="radiogroup" aria-label="Side" className="grid grid-cols-2 gap-[6px] bg-[rgba(15,15,15,0.5)] p-[5px]">
          {(["long", "short"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={side === s}
              onClick={() => setSide(s)}
              className={cn(
                "flex h-[38px] items-center justify-center gap-[6px] text-[13px] transition-colors",
                s === "long" ? "text-trade-long" : "text-trade-short",
                side === s ? (s === "long" ? "bg-trade-long/15" : "bg-trade-short/15") : "hover:bg-white/[0.03]",
              )}
            >
              {s === "long" ? <ArrowUpRight aria-hidden className="h-[14px] w-[14px]" /> : <ArrowDownRight aria-hidden className="h-[14px] w-[14px]" />}
              {s === "long" ? "Long" : "Short"}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-[15px]">
          <Row label="Free Margin">
            {mask(fmtNum(account.availableMargin, 2))} <span className="text-[10px] text-white/50">USDC</span>
          </Row>
          <Row label="Position">{heldHere ? `${heldHere.side === "LONG" ? "" : "-"}${fmtNum(Number(heldHere.size), digits)} ${sym}` : "—"}</Row>
        </div>

        {needsTrigger && (
          <div>
            <label htmlFor="trigger-price" className="text-[12px] text-white/50">
              Trigger Price <span className="text-white/30">· {kind}</span>
            </label>
            <div className={cn(field, "mt-[12px]")}>
              <input id="trigger-price" inputMode="decimal" value={triggerText} onChange={(e) => decimal.test(e.target.value) && setTriggerText(e.target.value)} placeholder="0" className={input} />
              <button type="button" onClick={() => setTriggerText(String(+market.markPrice.toFixed(market.markPrice < 10 ? 4 : 1)))} className="text-[12px] text-gold-accent">
                Mark
              </button>
              <span className="bg-gold-accent/15 px-[8px] py-[5px] text-[12px] text-white">USDC</span>
            </div>
            <p className="mt-[6px] flex gap-[5px] text-[10px] leading-[1.3] text-white/50">
              <Info aria-hidden className="mt-[1px] h-[12px] w-[12px] shrink-0" />
              No margin is reserved while the stop waits. When it triggers, your capacity is checked again, so it can be rejected then if margin or risk room is short.
            </p>
          </div>
        )}

        {needsLimit && (
          <div>
            <label htmlFor="limit-price" className="text-[12px] text-white/50">
              Limit Price
            </label>
            <div className={cn(field, "mt-[12px]")}>
              <input id="limit-price" inputMode="decimal" value={limitText} onChange={(e) => decimal.test(e.target.value) && setLimitText(e.target.value)} placeholder="0" className={input} />
              <button type="button" onClick={() => setLimitText(String(+market.markPrice.toFixed(market.markPrice < 10 ? 4 : 1)))} className="text-[12px] text-gold-accent">
                Mid
              </button>
              <span className="bg-gold-accent/15 px-[8px] py-[5px] text-[12px] text-white">USDC</span>
            </div>
            {plain && (
            <div className="mt-[12px] flex items-center justify-between gap-[8px]">
              <Checkbox checked={postOnly} onChange={setPostOnly} label="Post only" />
              <span className="flex items-center gap-[8px] text-[12px] text-white/50">
                Expires
                <MiniSelect value={expiry} options={LIMIT_EXPIRIES} onChange={setExpiry} label="Limit order expiry" className="h-[28px] bg-gold-accent/10" />
              </span>
            </div>
            )}
          </div>
        )}

        <div>
          <label htmlFor="order-size" className="text-[12px] text-white/50">
            Size
          </label>
          <div className={cn(field, "mt-[12px] pr-[6px]", tooBig && "outline outline-1 outline-trade-short")}>
            <input id="order-size" inputMode="decimal" value={sizeText} onChange={(e) => onSize(e.target.value)} placeholder={unit === "USD" ? "0.00" : "0"} aria-invalid={tooBig} className={input} />
            <button type="button" onClick={() => applyPct(100)} className="px-[6px] text-[12px] text-gold-accent/70 hover:text-gold-accent">
              Max
            </button>
            <div role="radiogroup" aria-label="Order unit" className="flex bg-gold-accent/15 p-[3px]">
              {units.map((u) => {
                const on = (u === "USDC") === (unit === "USD");
                return (
                  <button key={u} type="button" role="radio" aria-checked={on} onClick={() => onUnit(u)} className={cn("h-[26px] px-[10px] text-[12px] transition-colors", on ? "bg-black/30 text-white" : "text-white/40 hover:text-white/70")}>
                    {u === "USDC" ? "USD" : shortSym(u)}
                  </button>
                );
              })}
            </div>
          </div>
          {reduceIssue ? (
            <p className="mt-[6px] text-[11px] text-trade-short">{reduceIssue}</p>
          ) : account.breached ? null : tooBig ? (
            <p className="mt-[6px] text-[11px] text-trade-short">{preview?.binding?.message ? `More than the maximum: ${preview.binding.message.toLowerCase()}.` : "More than your available capacity."}</p>
          ) : (
            serverBlock && <p className="mt-[6px] text-[11px] text-trade-short">{serverBlock}</p>
          )}
        </div>

        <input
          type="range"
          min={0}
          max={100}
          value={pct}
          onChange={(e) => applyPct(Number(e.target.value))}
          aria-label="Size as percent of capacity"
          className="h-[14px] w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:h-[14px] [&::-moz-range-thumb]:w-[14px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-[#F1E8D0] [&::-moz-range-thumb]:bg-gold-accent [&::-moz-range-track]:h-[2px] [&::-moz-range-track]:bg-white/10 [&::-webkit-slider-runnable-track]:h-[2px] [&::-webkit-slider-runnable-track]:bg-white/10 [&::-webkit-slider-thumb]:-mt-[6px] [&::-webkit-slider-thumb]:box-border [&::-webkit-slider-thumb]:h-[14px] [&::-webkit-slider-thumb]:w-[14px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-[#F1E8D0] [&::-webkit-slider-thumb]:bg-gold-accent"
          style={{ backgroundImage: `linear-gradient(rgb(var(--accent)),rgb(var(--accent)))`, backgroundSize: `${pct}% 2px`, backgroundPosition: "left center", backgroundRepeat: "no-repeat" }}
        />

        <Segmented
          options={PCTS}
          value={(PCTS.find((p) => p === `${pct}%`) ?? "") as (typeof PCTS)[number]}
          onChange={(p) => applyPct(p === "Max" ? 100 : parseInt(p, 10))}
          label="Size presets"
          className="justify-between"
          itemClassName="flex-1"
        />

        <Row label="Estimated capacity">
          {fmtNum(capacity, digits)} {sym}
        </Row>

        <div className="flex items-center justify-between">
          <Checkbox checked={tpsl} onChange={setTpsl} label="TP / SL" />
          <Checkbox checked={reduceOnly} onChange={setReduceOnly} label="Reduce only" />
        </div>

        {tpsl && (
          <div className="flex flex-col gap-[18px]">
            <TriggerField kind="Take profit" state={tp} onChange={setTp} side={side} entry={price} sizeBase={sizeBase} />
            <TriggerField kind="Stop loss" state={sl} onChange={setSl} side={side} entry={price} sizeBase={sizeBase} />
            {!bracketAllowed && (
              <p role="status" className="text-[11px] leading-[1.3] text-trade-short">
                TP / SL can only be attached to an order that opens a position. Set TP / SL on your open {sym} position in the Positions panel.
              </p>
            )}
            {bracketError && <p className="text-[11px] text-trade-short">{bracketError}</p>}
            <p className="flex gap-[5px] text-[10px] leading-[1.3] text-white/50">
              <Info aria-hidden className="mt-[1px] h-[14px] w-[14px] shrink-0" />
              TP / SL are checked with the entry and arm when it fills. Market exit: closes at the live book price (taker fee); a thin book may fill part and keep the rest armed. Limit exit: fills only at your limit price or better, otherwise it waits.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => void confirmThenSubmit()}
          disabled={!canSubmit}
          className={cn(
            "flex h-[48px] items-center justify-between pl-[16px] pr-[8px] text-[12px] transition-colors",
            canSubmit ? (side === "long" ? "bg-trade-long text-white hover:bg-trade-long/90" : "bg-trade-short text-white hover:bg-trade-short/90") : "cursor-not-allowed bg-[rgba(73,73,73,0.15)] text-[#434343]",
          )}
        >
          {busy ? "Placing order…" : `${side === "long" ? "Buy" : "Sell"} ${shortSym(sym)}`}
          <span className={cn("flex h-[31px] w-[31px] items-center justify-center", canSubmit ? "bg-black/20 text-white" : "bg-[#434343] text-white/40")}>
            {side === "long" ? <ArrowUpRight aria-hidden className="h-[13px] w-[13px]" /> : <ArrowDownLeft aria-hidden className="h-[13px] w-[13px] -scale-x-100" />}
          </span>
        </button>

        {placed && (
          <p role="status" className="bg-gold-accent/10 px-[11px] py-[9px] text-[12px] text-white/80">
            {placed}
          </p>
        )}
        {account.breached && (
          <p role="alert" className="flex items-center gap-[10px] bg-trade-short/10 px-[11px] py-[8px] text-[12px] leading-[1.2] text-trade-short">
            <AlertTriangle aria-hidden className="h-[23px] w-[23px] shrink-0" strokeWidth={1.5} />
            {live?.breachType === "DAILY_LOSS_BREACH" ? "This account reached its Daily Loss limit." : live?.breachType === "MAX_DRAWDOWN_BREACH" ? "This account reached its Max DD limit." : "This account is not active."} New orders are closed.
          </p>
        )}

        {live?.payoutLocked && !account.breached && (
          <p role="status" className="bg-gold-accent/10 px-[11px] py-[8px] text-[12px] leading-[1.3] text-white/80">
            Payout in progress: trading is paused on all your accounts until it is paid. The account then restarts at its starting balance.
          </p>
        )}
        {live?.overCap && !account.breached && (
          <p role="status" className="bg-gold-accent/10 px-[11px] py-[8px] text-[12px] leading-[1.3] text-white/80">Total exposure is above the {live.grossExposureMultiple}× equity cap. Only orders that reduce a position are accepted.</p>
        )}
        {live && !account.breached && (feedPaused || live.feedHealthy === false) && (
          <p role="status" className="bg-trade-short/10 px-[11px] py-[8px] text-[12px] leading-[1.3] text-trade-short">
            {feedPaused ? "Prices are delayed, trading is paused until the feed recovers." : "A price for one of your open positions is delayed, so the account is not evaluated right now."}
          </p>
        )}

        <div className="flex flex-col gap-[12px] border-t border-white/[0.06] pt-[14px]">
          <Row label="Order value">{fmtUsd(shownValue)}</Row>
          <Row label="Order size">
            {fmtNum(sizeBase, digits)} {sym}
          </Row>
          {/* Live accounts use cross margin: the backend has no per-position liquidation price, so none is invented. */}
          <Row label="Est. liquidation price">{!live && liq ? `$${fmtPrice(liq)}` : "—"}</Row>
          <Row label="Required margin">{fmtUsd(shownMargin)}</Row>
          <div className="flex items-center justify-between gap-[8px] text-[12px] leading-none">
            <span className="flex items-center gap-[4px] text-white/50">
              Estimated fee
              <Info aria-label="Taker fee on the order value; a resting limit order that adds liquidity pays the maker fee instead." className="h-[12px] w-[12px]" />
            </span>
            <span className="text-right text-white">
            {fmtUsd(shownFee, 4)}{" "}
            <span className="text-[10px] text-white/50">
              ({sized && preview?.feeRate ? (Number(preview.feeRate) * 100).toFixed(4) : (market.takerFee * 100).toFixed(4)}% {sized && preview?.liquidity ? preview.liquidity.toLowerCase() : "taker"})
            </span>
            </span>
          </div>
          {live ? (
            <>
              <Row label="Max order value">{account.breached ? fmtUsd(0, 0) : cap ? fmtUsd(cap.usd, 0) : "—"}</Row>
              <Row label="Risk room after fee">
                {sized && preview?.riskRoomAfterFee ? <span className={Number(preview.riskRoomAfterFee) <= 0 ? "text-trade-short" : "text-white"}>{fmtUsd(Number(preview.riskRoomAfterFee))}</span> : "—"}
              </Row>
            </>
          ) : (
            <Row label="Price protection">0.5%</Row>
          )}
        </div>

        <div className="border-t border-white/[0.06] pt-[14px]">
          <button type="button" onClick={() => setSummaryOpen((v) => !v)} aria-expanded={summaryOpen} className="flex w-full items-center justify-between text-[13px] text-gold-accent">
            Account Health
            {summaryOpen ? <ChevronUp aria-hidden className="h-[14px] w-[14px] text-gold-accent" /> : <ChevronDown aria-hidden className="h-[14px] w-[14px] text-gold-accent" />}
          </button>

          {summaryOpen && (
            <div className="mt-[14px] flex flex-col gap-[16px]">
              {/* Figma: equity and unrealized P&L share one gold-tinted card */}
              <div className="bg-gold-accent/10 px-[14px] pb-[12px] pt-[14px]">
                <p className="text-[11px] text-white/50">Account equity</p>
                <p className="mt-[6px] text-[22px] leading-none text-white">{mask(fmtUsd(account.equity))}</p>
                <div className="mt-[14px] border-t border-white/[0.08] pt-[12px]">
                  <Row label="Unrealized P&L">
                    <span className={live && live.unrealizedPnl !== 0 ? (live.unrealizedPnl > 0 ? "text-trade-long" : "text-trade-short") : "text-white"}>{mask(fmtUsd(live?.unrealizedPnl ?? 0))}</span>
                  </Row>
                </div>
              </div>

              {/* Demo accounts have no risk numbers: fall back to the old used / limit values. */}
              {/* Loss used today / since start against its limit; past the limit the bar is simply full */}
              <Meter
                title="Daily Loss"
                used={`${account.dailyLossUsed > 0 ? "-" : ""}${fmtUsd(account.dailyLossUsed)}`}
                limit={fmtUsd(account.dailyLossLimit, 0)}
                usedClass="text-trade-blue"
                pct={(account.dailyLossUsed / account.dailyLossLimit) * 100}
                fill="bg-trade-blue"
                track="bg-trade-blue/20"
              />
              <Meter
                title="Max DD"
                used={`${account.maxDdUsed > 0 ? "-" : ""}${fmtUsd(account.maxDdUsed)}`}
                limit={fmtUsd(account.maxDdLimit, 0)}
                usedClass="text-trade-short"
                pct={(account.maxDdUsed / account.maxDdLimit) * 100}
                fill="bg-trade-short"
                track="bg-trade-short/20"
              />
              {/* Official basis: closed net vs the target (a negative closed net reads red, the bar stays at 0). Hidden when the stage has no target. */}
              {account.profitTargetEnabled !== false && (
              <Meter
                title="Profit Target"
                used={`${account.profitMade < 0 ? "-" : ""}${fmtUsd(Math.abs(account.profitMade), 0)}`}
                limit={fmtUsd(account.profitGoal, 0)}
                usedClass={account.profitMade < 0 ? "text-trade-short" : "text-white/60"}
                pct={account.profitTarget}
                fill="bg-trade-long"
                track="bg-trade-long/20"
              />
              )}

              <Row label="Leverage Used">{live && live.equity > 0 ? (live.grossExposure / live.equity).toFixed(2) : 0}×</Row>

            </div>
          )}
        </div>
      </div>

      <TradingPrefsDialog open={prefsOpen} onClose={() => setPrefsOpen(false)} />
      {confirmDialog}
      <MarginModeDialog open={marginOpen} onClose={() => setMarginOpen(false)} symbol={market.symbol} />
      <LeverageDialog open={leverageOpen} onClose={() => setLeverageOpen(false)} market={{ ...market, maxLeverage: levCap }} value={leverage} onConfirm={setLevPick} />
    </section>
  );
}