"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronUp, Info, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum, fmtPrice, fmtUsd, type Market, type TerminalAccount } from "./data";
import { LeverageDialog } from "./LeverageDialog";
import { LIMIT_EXPIRIES, decimalsOf, errorText, floorToStep, isLive, placeOrder, useMarketRules, useOrderPreview, type LimitExpiry, type LiveAccount, type PreviewBody } from "./tradingApi";
import { Checkbox, Segmented, Switch } from "./ui";

const PCTS = ["25%", "50%", "75%", "100%", "Custom"] as const;
const STOP_KINDS = ["Stop market", "Stop limit"] as const;
type Tab = "Market" | "Limit" | "Stop";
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
    <span className={cn("relative inline-flex items-center", className)}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        aria-label={label}
        className="h-full cursor-pointer appearance-none bg-transparent pl-[7px] pr-[20px] text-[12px] text-white outline-none [&>option]:bg-[#1f1c16]"
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-[5px] h-[11px] w-[11px] text-white" />
    </span>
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

/** Account summary bar: label + big "left" / "to go" on the right, thin bar, caption underneath. */
function Meter({ title, right, pct, fill, track, caption }: { title: string; right: ReactNode; pct: number; fill: string; track: string; caption: ReactNode }) {
  const v = Math.min(100, Math.max(0, pct));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-[8px] text-[13px] text-white">
        <span>{title}</span>
        <span>{right}</span>
      </div>
      <div className={cn("mt-[8px] h-[6px] w-full", track)} role="progressbar" aria-label={title} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn("h-full", fill)} style={{ width: `${v}%` }} />
      </div>
      <div className="mt-[6px] text-[11px] text-white/50">{caption}</div>
    </div>
  );
}

/** Figma order entry panel (right column) incl. TP / SL and Account Health. */
export function OrderForm({ account, market, onChanged }: { account: TerminalAccount | LiveAccount; market: Market; onChanged?: () => void }) {
  const [tab, setTab] = useState<Tab>("Market");
  const [stopKind, setStopKind] = useState<(typeof STOP_KINDS)[number]>("Stop market");
  const [triggerText, setTriggerText] = useState("");
  // Spec: the selected leverage starts at min(3x, maximum available). The account plan can lower the maximum (see planCap).
  const [levPick, setLevPick] = useState<number>(Math.min(3, market.maxLeverage));
  const [planCap, setPlanCap] = useState<number | null>(null);
  const [expiry, setExpiry] = useState<LimitExpiry>("GTC");
  const [postOnly, setPostOnly] = useState(false);
  const [leverageOpen, setLeverageOpen] = useState(false);
  const [side, setSide] = useState<Side>("long");
  const [unit, setUnit] = useState<Unit>("USD");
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
  const live = isLive(account) ? account : null;
  const rules = useMarketRules(market.symbol);

  const sym = market.symbol;
  const units = ["USDC", sym];
  const needsLimit = tab === "Limit" || (tab === "Stop" && stopKind === "Stop limit");
  const needsTrigger = tab === "Stop";
  const orderType = tab === "Market" ? "MARKET" : tab === "Limit" ? "LIMIT" : stopKind === "Stop limit" ? "STOP_LIMIT" : "STOP_MARKET";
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
  const previewBody: PreviewBody | null =
    live && rules && entryReady
      ? sizeBase > 0
        ? { symbol: sym, side: side === "long" ? "BUY" : "SELL", type: orderType, size: floorToStep(sizeBase, rules.sizeStep), leverage, ...prices, reduceOnly, postOnly: tab === "Limit" && postOnly }
        : { symbol: sym, side: side === "long" ? "BUY" : "SELL", type: orderType, notionalUsd: String(Math.max(rules.minNotionalUsd, 10)), leverage, ...prices, reduceOnly: false }
      : null;
  const preview = useOrderPreview(live?.id ?? null, previewBody);
  const sized = sizeBase > 0;
  useEffect(() => {
    if (preview?.maxLeverage) setPlanCap(preview.maxLeverage);
  }, [preview?.maxLeverage]);

  // Capacity: the server maximum for a NEW entry (margin, exposure cap, position cap, liquidity guard), plus what the opposite position closes.
  const serverMaxBase = preview?.maxNotionalUsd != null ? Number(preview.maxNotionalUsd) / price : null;
  const localCapacity = (account.availableMargin * leverage) / price;
  const capacity = reduceOnly ? oppositeHeld : oppositeHeld + (serverMaxBase ?? localCapacity);
  const value = sizeBase * price;
  const margin = value / leverage;
  const fee = value * market.takerFee;
  const liq = sizeBase > 0 ? price * (side === "long" ? 1 - 1 / leverage : 1 + 1 / leverage) : null;
  const tooBig = sizeBase > capacity + 1e-9;
  const digits = live && rules ? decimalsOf(rules.sizeStep) : price < 10 ? 2 : 5;

  const serverBlock = sized && preview?.status === "BLOCKED" ? preview.rejection?.message : null;
  const feedPaused = preview?.feedStatus === "PAUSED";
  const shownValue = sized && preview?.notionalUsd ? Number(preview.notionalUsd) : value;
  const shownMargin = sized && preview?.initialMargin ? Number(preview.initialMargin) : margin;
  const shownFee = sized && preview?.estimatedFee ? Number(preview.estimatedFee) : fee;
  const canSubmit = !account.breached && !busy && !serverBlock && !feedPaused && sizeBase > 0 && !tooBig && entryReady;

  // Percent of capacity -> size (keeps the field in the selected unit).
  const applyPct = (p: number) => {
    setPct(p);
    const base = (capacity * p) / 100;
    setSizeText(p === 0 ? "" : unit === "base" ? base.toFixed(digits) : (base * price).toFixed(2));
  };
  const onSize = (t: string) => {
    if (!decimal.test(t)) return;
    setSizeText(t);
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
      setPlaced(`${side === "long" ? "Buy" : "Sell"} ${fmtNum(sizeBase, digits)} ${sym} ${tab === "Limit" ? `limit @ ${fmtPrice(price)}` : "at market"}${exits ? ` with ${exits}` : ""} (demo, not sent)`);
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
        postOnly: tab === "Limit" && postOnly ? true : undefined,
        expiry: tab === "Limit" ? expiry : undefined,
      });
      const filled = res.fills.length > 0;
      let msg = res.duplicate
        ? "This order was already submitted."
        : filled
          ? `${side === "long" ? "Bought" : "Sold"} ${size} ${sym} at ${fmtPrice(Number(res.fills[0].price))}`
          : tab === "Stop"
            ? `${stopKind} placed: ${side === "long" ? "buy" : "sell"} ${size} ${sym}, trigger ${fmtPrice(Number(triggerText))}`
            : `Limit order placed: ${side === "long" ? "buy" : "sell"} ${size} ${sym} @ ${fmtPrice(Number(limitText))}`;
      // TP / SL need an open position, so they are attached once the entry has filled.
      if (tpsl && (tp.value || sl.value)) {
        if (!filled) msg += ". TP / SL were not attached: they need an open position (add them after the order fills).";
        else {
          const exitSide = side === "long" ? "SELL" : "BUY";
          const legs = [
            { kind: "TAKE_PROFIT" as const, label: "TP", price: triggerPrice(tp, "Take profit", side, price) },
            { kind: "STOP_LOSS" as const, label: "SL", price: triggerPrice(sl, "Stop loss", side, price) },
          ].filter((l) => l.price);
          const failed: string[] = [];
          for (const l of legs) {
            try {
              await placeOrder(live.id, { symbol: sym, side: exitSide, type: l.kind, closePosition: true, triggerPrice: String(+(l.price as number).toFixed(8)), leverage, reduceOnly: true });
            } catch (e) {
              failed.push(`${l.label}: ${errorText(e)}`);
            }
          }
          msg += failed.length ? `. Not placed: ${failed.join("; ")}` : `, ${legs.map((l) => l.label).join(" + ")} set`;
        }
      }
      setPlaced(msg);
      applyPct(0);
      onChanged?.();
    } catch (e) {
      setPlaced(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Place order" className="flex flex-col bg-gold-accent/[0.09] pb-[20px]">
      <div className="flex flex-col gap-[14px] px-[16px] pt-[16px]">
        {/* Margin mode + leverage + settings (layout after the client's reference) */}
        <div className="flex items-center gap-[8px]">
          {/* shortcut: only cross margin exists; isolated arrives with the backend. */}
          <span className="flex h-[38px] items-center justify-between bg-gold-accent/10 px-[12px] text-[13px] text-white flex-1">
            Cross <ChevronDown aria-hidden className="h-[13px] w-[13px] text-white/50" />
          </span>
          <button type="button" onClick={() => setLeverageOpen(true)} aria-haspopup="dialog" aria-label={`Leverage ${leverage}×`} className="flex h-[38px] items-center justify-between bg-gold-accent/10 px-[12px] text-[13px] text-white flex-1 hover:bg-gold-accent/15">
            {leverage}× <ChevronDown aria-hidden className="h-[13px] w-[13px] text-white/50" />
          </button>
          <SlidersHorizontal aria-label="Order settings" className="h-[20px] w-[20px] shrink-0 text-white/60" strokeWidth={1.5} />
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
                "h-[38px] text-[13px] transition-colors",
                s === "long" ? "text-trade-long" : "text-trade-short",
                side === s ? (s === "long" ? "border border-trade-long/40 bg-trade-long/15" : "border border-trade-short/40 bg-trade-short/15") : "hover:bg-white/[0.03]",
              )}
            >
              {s === "long" ? "Buy / Long" : "Sell / Short"}
            </button>
          ))}
        </div>

        {/* Market | Limit | Stop ▾ */}
        <div role="tablist" aria-label="Order type" className="flex items-center gap-[18px] border-b border-white/[0.06]">
          {(["Market", "Limit"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn("-mb-px border-b-2 pb-[8px] text-[13px] transition-colors", tab === t ? "border-gold-accent text-white" : "border-transparent text-white/50 hover:text-white/80")}
            >
              {t}
            </button>
          ))}
          <span className={cn("relative -mb-px flex items-center border-b-2 pb-[8px]", tab === "Stop" ? "border-gold-accent" : "border-transparent")}>
            <select
              aria-label="Stop order type"
              value={tab === "Stop" ? stopKind : ""}
              onChange={(e) => {
                setStopKind(e.target.value as (typeof STOP_KINDS)[number]);
                setTab("Stop");
              }}
              className={cn("cursor-pointer appearance-none bg-transparent pr-[16px] text-[13px] outline-none [&>option]:bg-[#1f1c16]", tab === "Stop" ? "text-white" : "text-white/50")}
            >
              {tab !== "Stop" && <option value="">Stop</option>}
              {STOP_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute right-0 top-[3px] h-[12px] w-[12px] text-white/50" />
          </span>
        </div>

        <div className="flex flex-col gap-[15px]">
          <Row label="Available to trade">
            {fmtNum(account.availableMargin, 2)} <span className="text-[10px] text-white/50">USDC</span>
          </Row>
          <Row label="Position">{heldHere ? `${heldHere.side === "LONG" ? "" : "-"}${fmtNum(Number(heldHere.size), digits)} ${sym}` : "—"}</Row>
        </div>

        {needsTrigger && (
          <div>
            <label htmlFor="trigger-price" className="text-[12px] text-white/50">
              Trigger price
            </label>
            <div className={cn(field, "mt-[8px]")}>
              <input id="trigger-price" inputMode="decimal" value={triggerText} onChange={(e) => decimal.test(e.target.value) && setTriggerText(e.target.value)} placeholder="0.00" className={input} />
              <button type="button" onClick={() => setTriggerText(String(+market.markPrice.toFixed(market.markPrice < 10 ? 4 : 1)))} className="text-[12px] text-gold-accent">
                Mark
              </button>
              <span className="text-[12px] text-white/50">USDC</span>
            </div>
          </div>
        )}

        {needsLimit && (
          <div>
            <label htmlFor="limit-price" className="text-[12px] text-white/50">
              Limit price
            </label>
            <div className={cn(field, "mt-[12px]")}>
              <input id="limit-price" inputMode="decimal" value={limitText} onChange={(e) => decimal.test(e.target.value) && setLimitText(e.target.value)} placeholder="0" className={input} />
              <button type="button" onClick={() => setLimitText(String(+market.markPrice.toFixed(market.markPrice < 10 ? 4 : 1)))} className="text-[12px] text-gold-accent">
                Mid
              </button>
              <span className="bg-gold-accent/15 px-[8px] py-[5px] text-[12px] text-white">USDC</span>
            </div>
            {tab === "Limit" && (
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
            {unit === "USD" ? "Order value" : "Order size"}
          </label>
          <div className={cn(field, "mt-[12px] pr-[6px]", tooBig && "outline outline-1 outline-trade-short")}>
            <input id="order-size" inputMode="decimal" value={sizeText} onChange={(e) => onSize(e.target.value)} placeholder={unit === "USD" ? "0.00" : "0"} aria-invalid={tooBig} className={input} />
            <button type="button" onClick={() => applyPct(100)} className="bg-gold-accent/15 px-[8px] py-[4px] text-[12px] text-gold-accent">
              Max
            </button>
            <MiniSelect value={unit === "USD" ? "USDC" : sym} options={units} onChange={onUnit} label="Order unit" className="h-[30px]" />
          </div>
          {tooBig && <p className="mt-[6px] text-[11px] text-trade-short">{preview?.binding?.message ? `More than the maximum: ${preview.binding.message.toLowerCase()}.` : "More than your available capacity."}</p>}
          {!tooBig && serverBlock && <p className="mt-[6px] text-[11px] text-trade-short">{serverBlock}</p>}
        </div>

        <input
          type="range"
          min={0}
          max={100}
          value={pct}
          onChange={(e) => applyPct(Number(e.target.value))}
          aria-label="Size as percent of capacity"
          className="h-[12px] w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:h-[12px] [&::-moz-range-thumb]:w-[12px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#F1E8D0] [&::-moz-range-thumb]:bg-gold-accent [&::-moz-range-track]:h-[2px] [&::-moz-range-track]:bg-white/10 [&::-webkit-slider-runnable-track]:h-[2px] [&::-webkit-slider-runnable-track]:bg-white/10 [&::-webkit-slider-thumb]:-mt-[5px] [&::-webkit-slider-thumb]:h-[12px] [&::-webkit-slider-thumb]:w-[12px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#F1E8D0] [&::-webkit-slider-thumb]:bg-gold-accent"
          style={{ backgroundImage: `linear-gradient(#99804A,#99804A)`, backgroundSize: `${pct}% 2px`, backgroundPosition: "left center", backgroundRepeat: "no-repeat" }}
        />

        <Segmented
          options={PCTS}
          value={(PCTS.find((p) => p === `${pct}%`) ?? (sizeBase > 0 ? "Custom" : "")) as (typeof PCTS)[number]}
          onChange={(p) => (p === "Custom" ? document.getElementById("order-size")?.focus() : applyPct(parseInt(p, 10)))}
          label="Size presets"
          className="justify-between"
          itemClassName="flex-1"
        />

        <Row label="Estimated capacity">
          {fmtNum(capacity, digits)} {sym}
        </Row>

        <div className="flex items-center justify-between">
          <Switch checked={tpsl} onChange={setTpsl} label="TP / SL" />
          <Switch checked={reduceOnly} onChange={setReduceOnly} label="Reduce only" />
        </div>

        {tpsl && (
          <div className="flex flex-col gap-[18px]">
            <TriggerField kind="Take profit" state={tp} onChange={setTp} side={side} entry={price} sizeBase={sizeBase} />
            <TriggerField kind="Stop loss" state={sl} onChange={setSl} side={side} entry={price} sizeBase={sizeBase} />
            <p className="flex gap-[5px] text-[10px] leading-[1.3] text-white/50">
              <Info aria-hidden className="mt-[1px] h-[14px] w-[14px] shrink-0" />
              When the mark price or the order book reaches your trigger, the whole position is closed at the live book price (taker fee). A thin book may fill only part of it, the rest stays armed.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSubmit}
          className={cn(
            "flex h-[48px] items-center justify-between pl-[16px] pr-[8px] text-[12px] transition-colors",
            canSubmit ? (side === "long" ? "bg-trade-long text-white hover:bg-trade-long/90" : "bg-trade-short text-white hover:bg-trade-short/90") : "cursor-not-allowed bg-[rgba(73,73,73,0.15)] text-[#434343]",
          )}
        >
          {busy ? "Placing order…" : `${side === "long" ? "Buy / Long" : "Sell / Short"} ${sym}`}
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
              <Row label="Max order value">{preview?.maxNotionalUsd != null ? fmtUsd(Number(preview.maxNotionalUsd), 0) : "—"}</Row>
              <Row label="Risk room after fee">
                {sized && preview?.riskRoomAfterFee ? <span className={Number(preview.riskRoomAfterFee) <= 0 ? "text-trade-short" : "text-white"}>{fmtUsd(Number(preview.riskRoomAfterFee))}</span> : "—"}
              </Row>
            </>
          ) : (
            <Row label="Price protection">0.5%</Row>
          )}
        </div>

        <div className="border-t border-white/[0.06] pt-[14px]">
          <button type="button" onClick={() => setSummaryOpen((v) => !v)} aria-expanded={summaryOpen} className="flex w-full items-center justify-between text-[13px] text-white">
            Account summary
            {summaryOpen ? <ChevronUp aria-hidden className="h-[14px] w-[14px] text-white/60" /> : <ChevronDown aria-hidden className="h-[14px] w-[14px] text-white/60" />}
          </button>

          {summaryOpen && (
            <div className="mt-[14px] flex flex-col gap-[16px]">
              <div className="flex items-end justify-between gap-[8px]">
                <div>
                  <p className="text-[11px] text-white/50">Account equity</p>
                  <p className="mt-[4px] text-[22px] leading-none text-white">{fmtUsd(account.equity)}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-white/50">Unrealized P&amp;L</p>
                  <p className={cn("mt-[4px] text-[14px] leading-none", live && live.unrealizedPnl !== 0 ? (live.unrealizedPnl > 0 ? "text-trade-long" : "text-trade-short") : "text-white")}>{fmtUsd(live?.unrealizedPnl ?? 0)}</p>
                </div>
              </div>

              {/* Demo accounts have no risk numbers: fall back to the old used / limit values. */}
              <Meter
                title="Daily loss"
                right={<>{fmtUsd(live ? live.dailyLossRoom : account.dailyLossLimit - account.dailyLossUsed, 0)} <span className="text-white/50">left</span></>}
                pct={(account.dailyLossUsed / account.dailyLossLimit) * 100}
                fill="bg-trade-blue"
                track="bg-trade-blue/15"
                caption={live ? `${((account.dailyLossUsed / account.dailyLossLimit) * live.dailyLossRatePct).toFixed(2)}% / ${live.dailyLossRatePct}% limit` : `${fmtUsd(account.dailyLossUsed)} / ${fmtUsd(account.dailyLossLimit, 0)}`}
              />
              <Meter
                title="Max drawdown"
                right={<>{fmtUsd(live ? live.maxDdRoom : account.maxDdLimit - account.maxDdUsed, 0)} <span className="text-white/50">left</span></>}
                pct={(account.maxDdUsed / account.maxDdLimit) * 100}
                fill="bg-trade-short"
                track="bg-trade-short/15"
                caption={live ? `${((account.maxDdUsed / account.maxDdLimit) * live.maxDdRatePct).toFixed(2)}% / ${live.maxDdRatePct}% limit` : `${fmtUsd(account.maxDdUsed)} / ${fmtUsd(account.maxDdLimit, 0)}`}
              />
              <Meter
                title="Profit milestone"
                right={<>{fmtUsd(live ? live.profitRemaining : Math.max(0, account.profitGoal - account.profitMade))} <span className="text-white/50">to go</span></>}
                pct={account.profitTarget}
                fill="bg-trade-long"
                track="bg-trade-long/15"
                caption={
                  <span className="flex justify-between">
                    <span>{fmtUsd(Math.max(0, account.profitMade))} realized</span>
                    <span>Target {fmtUsd(account.profitGoal)}</span>
                  </span>
                }
              />

              {live && (
                // Margin in use: open positions + margin held for resting orders, as a share of equity.
                <div className="bg-[rgba(15,15,15,0.5)] p-[12px]">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-white/60">Margin allocated</span>
                    <span className="text-white">{live.equity > 0 ? (((live.marginUsed + live.reservedMargin) / live.equity) * 100).toFixed(1) : "0.0"}%</span>
                  </div>
                  <div className="mt-[8px] flex h-[6px] w-full bg-white/[0.06]" aria-hidden>
                    <div className="h-full bg-gold-accent" style={{ width: `${Math.min(100, live.equity > 0 ? (live.marginUsed / live.equity) * 100 : 0)}%` }} />
                    <div className="h-full bg-gold-accent/40" style={{ width: `${Math.min(100, live.equity > 0 ? (live.reservedMargin / live.equity) * 100 : 0)}%` }} />
                  </div>
                  <div className="mt-[10px] grid grid-cols-2 gap-[8px] text-[11px]">
                    <div>
                      <p className="flex items-center gap-[5px] text-white/50">
                        <span aria-hidden className="h-[6px] w-[6px] rounded-full bg-gold-accent" /> Positions
                      </p>
                      <p className="mt-[3px] text-[13px] text-white">{fmtUsd(live.marginUsed)}</p>
                    </div>
                    <div>
                      <p className="flex items-center gap-[5px] text-white/50">
                        <span aria-hidden className="h-[6px] w-[6px] rounded-full bg-gold-accent/40" /> Reserved for orders
                      </p>
                      <p className="mt-[3px] text-[13px] text-white">{fmtUsd(live.reservedMargin)}</p>
                    </div>
                  </div>
                </div>
              )}

              <Row label="Leverage used">{live && live.equity > 0 ? (live.grossExposure / live.equity).toFixed(2) : 0}×</Row>

              <div className="flex items-center justify-between text-[12px]">
                <span className="text-white/50">{live ? `${live.stage === "FUNDED" ? "Funded" : "Challenge"} account` : "Demo account"}</span>
                <a href="/rules" target="_blank" rel="noopener" className="flex items-center gap-[3px] text-gold-accent hover:underline">
                  Account rules <ArrowUpRight aria-hidden className="h-[13px] w-[13px]" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      <LeverageDialog open={leverageOpen} onClose={() => setLeverageOpen(false)} market={{ ...market, maxLeverage: levCap }} value={leverage} onConfirm={setLevPick} />
    </section>
  );
}