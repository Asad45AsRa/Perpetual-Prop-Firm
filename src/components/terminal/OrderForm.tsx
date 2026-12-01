"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronUp, Info, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum, fmtPrice, fmtUsd, type Market, type TerminalAccount } from "./data";
import { LeverageDialog } from "./LeverageDialog";
import { LIMIT_EXPIRIES, decimalsOf, errorText, floorToStep, isLive, placeOrder, useMarketRules, useOrderPreview, type LimitExpiry, type LiveAccount, type PreviewBody } from "./tradingApi";
import { Checkbox, PanelTabs, Segmented } from "./ui";

const TABS = ["Market", "Limit"] as const;
const PCTS = ["25%", "50%", "75%", "100%", "Max"] as const;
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

/** Figma account-health bar: label + "used / limit", 15px bar on a tinted track. */
function HealthBar({ label, value, used, limit, fill, track, tone }: { label: string; value: string; used: number; limit: number; fill: string; track: string; tone: string }) {
  const pct = Math.min(100, Math.max(0, (used / limit) * 100));
  return (
    <div>
      <div className="flex items-center justify-between text-[12px] leading-[1.3] text-white/50">
        <span>{label}</span>
        <span>
          <span className={tone}>{value}</span> / {fmtUsd(limit, 0)}
        </span>
      </div>
      <div className={cn("mt-[10px] h-[15px] w-full", track)} role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        {/* Keep a sliver so an empty bar still shows its colour (Figma). */}
        <div className={cn("h-full", fill)} style={{ width: `${Math.max(pct, 3)}%` }} />
      </div>
    </div>
  );
}

/** Figma order entry panel (right column) incl. TP / SL and Account Health. */
export function OrderForm({ account, market, onChanged }: { account: TerminalAccount | LiveAccount; market: Market; onChanged?: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Market");
  // Spec: the selected leverage starts at min(3x, maximum available). The account plan can lower the maximum (see planCap).
  const [levPick, setLevPick] = useState<number>(Math.min(3, market.maxLeverage));
  const [planCap, setPlanCap] = useState<number | null>(null);
  const [expiry, setExpiry] = useState<LimitExpiry>("GTC");
  const [postOnly, setPostOnly] = useState(false);
  const [leverageOpen, setLeverageOpen] = useState(false);
  const [side, setSide] = useState<Side>("long");
  const [unit, setUnit] = useState<Unit>("base");
  const [sizeText, setSizeText] = useState("");
  const [limitText, setLimitText] = useState("");
  const [pct, setPct] = useState(0);
  const [tpsl, setTpsl] = useState(false);
  const [tp, setTp] = useState<TriggerState>(emptyTrigger);
  const [sl, setSl] = useState<TriggerState>(emptyTrigger);
  const [reduceOnly, setReduceOnly] = useState(false);
  const [healthOpen, setHealthOpen] = useState(true);
  const [placed, setPlaced] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const live = isLive(account) ? account : null;
  const rules = useMarketRules(market.symbol);

  const sym = market.symbol;
  const units = [sym, "USD"];
  const price = tab === "Limit" && Number(limitText) > 0 ? Number(limitText) : market.markPrice;
  // Highest leverage this account may use here: the lower of the market maximum and the plan maximum (the server tells the plan maximum).
  const levCap = Math.min(market.maxLeverage, planCap ?? Infinity);
  const leverage = Math.max(1, Math.min(levPick, levCap));
  const sizeBase = Math.max(0, unit === "base" ? Number(sizeText) || 0 : (Number(sizeText) || 0) / price);
  const heldHere = live?.positions.find((p) => p.symbol === sym);
  // Size that closes (part of) the open position when the order goes the other way.
  const oppositeHeld = heldHere && (heldHere.side === "LONG") !== (side === "long") ? Number(heldHere.size) : 0;

  // Server preview of the ticket (real fee, margin, maximum size, the first rule that would refuse the order).
  // With no size typed yet, a minimum-value probe is sent: the limits it reports do not depend on the size.
  const entryReady = tab === "Market" || Number(limitText) > 0;
  const previewBody: PreviewBody | null =
    live && rules && entryReady
      ? sizeBase > 0
        ? { symbol: sym, side: side === "long" ? "BUY" : "SELL", type: tab === "Limit" ? "LIMIT" : "MARKET", size: floorToStep(sizeBase, rules.sizeStep), leverage, limitPrice: tab === "Limit" ? limitText : undefined, reduceOnly, postOnly: tab === "Limit" && postOnly }
        : { symbol: sym, side: side === "long" ? "BUY" : "SELL", type: tab === "Limit" ? "LIMIT" : "MARKET", notionalUsd: String(Math.max(rules.minNotionalUsd, 10)), leverage, limitPrice: tab === "Limit" ? limitText : undefined, reduceOnly: false }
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
  const canSubmit = !account.breached && !busy && !serverBlock && !feedPaused && sizeBase > 0 && !tooBig && (tab === "Market" || Number(limitText) > 0);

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
    setPct(Math.min(100, Math.round((base / capacity) * 100)));
  };
  const onUnit = (u: string) => {
    const next: Unit = u === "USD" ? "USD" : "base";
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
        type: tab === "Limit" ? "LIMIT" : "MARKET",
        size,
        limitPrice: tab === "Limit" ? limitText : undefined,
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
      <PanelTabs tabs={TABS} value={tab} onChange={setTab} label="Order type" />

      <div className="flex flex-col gap-[16px] px-[16px] pt-[12px]">
        <div>
          <div className="flex items-end justify-between text-[12px] text-white/50">
            <div className="flex gap-[14px]">
              <span className="w-[90px]">Margin type</span>
              <span>Leverage</span>
            </div>
            <SlidersHorizontal aria-label="Order settings" className="h-[20px] w-[20px] text-white/70" strokeWidth={1.5} />
          </div>
          <div className="mt-[10px] flex gap-[14px]">
            {/* shortcut: only cross margin exists; isolated arrives with the backend. */}
            <span className="flex h-[35px] w-[90px] items-center justify-center bg-gold-accent/10 text-[12px] text-white">Cross</span>
            <button
              type="button"
              onClick={() => setLeverageOpen(true)}
              aria-haspopup="dialog"
              className="flex h-[35px] flex-1 items-center justify-between bg-gold-accent/10 px-[11px] text-[12px] text-white hover:bg-gold-accent/15"
            >
              {leverage}×
              <ChevronDown aria-hidden className="h-[12px] w-[12px]" />
            </button>
          </div>
        </div>

        <div role="radiogroup" aria-label="Side" className="flex h-[48px] items-center gap-[6px] bg-[rgba(15,15,15,0.5)] px-[8px]">
          {(["long", "short"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={side === s}
              onClick={() => setSide(s)}
              className={cn(
                "flex h-[31px] flex-1 items-center justify-center gap-[3px] text-[12px] capitalize transition-colors",
                s === "long" ? "text-trade-long" : "text-trade-short",
                side === s && (s === "long" ? "bg-trade-long/15" : "bg-trade-short/15"),
              )}
            >
              {s === "long" ? <ArrowUpRight aria-hidden className="h-[11px] w-[11px]" /> : <ArrowDownLeft aria-hidden className="h-[11px] w-[11px] -scale-x-100" />}
              {s}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-[15px]">
          <Row label="Free Margin">
            {fmtNum(account.availableMargin, 3)} <span className="text-[10px] text-white/50">USDC</span>
          </Row>
          <Row label="Position">{heldHere ? `${heldHere.side === "LONG" ? "" : "-"}${fmtNum(Number(heldHere.size), digits)} ${sym}` : "—"}</Row>
        </div>

        {tab === "Limit" && (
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
            <div className="mt-[12px] flex items-center justify-between gap-[8px]">
              <Checkbox checked={postOnly} onChange={setPostOnly} label="Post only" />
              <span className="flex items-center gap-[8px] text-[12px] text-white/50">
                Expires
                <MiniSelect value={expiry} options={LIMIT_EXPIRIES} onChange={setExpiry} label="Limit order expiry" className="h-[28px] bg-gold-accent/10" />
              </span>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="order-size" className="text-[12px] text-white/50">
            Size
          </label>
          <div className={cn(field, "mt-[12px] pr-[6px]", tooBig && "outline outline-1 outline-trade-short")}>
            <input id="order-size" inputMode="decimal" value={sizeText} onChange={(e) => onSize(e.target.value)} placeholder="0" aria-invalid={tooBig} className={input} />
            <button type="button" onClick={() => applyPct(100)} className="text-[12px] text-gold-accent">
              Max
            </button>
            <Segmented options={units} value={unit === "base" ? sym : "USD"} onChange={onUnit} label="Size unit" className="p-[4px]" />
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
            <p className="flex gap-[5px] text-[10px] leading-[1.3] text-white/50">
              <Info aria-hidden className="mt-[1px] h-[14px] w-[14px] shrink-0" />
              When the mark price or the order book reaches your trigger, the whole position is closed at the live book price (taker fee). A thin book may fill only part of it, the rest stays armed.
            </p>
          </div>
        )}

        {/* shortcut: copy trading across accounts is not built; always opens on the selected account. */}
        <div className="flex h-[40px] items-center justify-between bg-gold-accent/10 px-[11px] text-[12px] text-white">
          Open on
          <span className="flex items-center gap-[8px]">
            1 account <ChevronDown aria-hidden className="h-[12px] w-[12px]" />
          </span>
        </div>

        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSubmit}
          className={cn(
            "flex h-[48px] items-center justify-between pl-[16px] pr-[8px] text-[12px] transition-colors",
            canSubmit ? (side === "long" ? "bg-trade-long text-white hover:bg-trade-long/90" : "bg-trade-short text-white hover:bg-trade-short/90") : "cursor-not-allowed bg-[rgba(73,73,73,0.15)] text-[#434343]",
          )}
        >
          {side === "long" ? "Buy" : "Sell"} {sym}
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

        <div className="flex flex-col gap-[15px]">
          <Row label="Order value">{fmtUsd(shownValue)}</Row>
          <Row label="Order size">
            {fmtNum(sizeBase, digits)} {sym}
          </Row>
          {/* Live accounts use cross margin: the backend has no per-position liquidation price, so none is invented. */}
          <Row label="Est. liquidation price">{!live && liq ? `$${fmtPrice(liq)}` : "—"}</Row>
          <Row label="Required margin">{fmtUsd(shownMargin)}</Row>
          <Row label="Estimated fee">
            {fmtUsd(shownFee, 4)}{" "}
            <span className="text-[10px] text-white/50">
              ({sized && preview?.feeRate ? (Number(preview.feeRate) * 100).toFixed(4) : (market.takerFee * 100).toFixed(4)}% {sized && preview?.liquidity ? preview.liquidity.toLowerCase() : "taker"})
            </span>
          </Row>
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

        <div className="border-t border-white/10 pt-[20px]">
          <button type="button" onClick={() => setHealthOpen((v) => !v)} aria-expanded={healthOpen} className="flex w-full items-center justify-between text-[12px] text-gold-accent">
            Account Health
            {healthOpen ? <ChevronUp aria-hidden className="h-[12px] w-[12px] text-white/60" /> : <ChevronDown aria-hidden className="h-[12px] w-[12px] text-white/60" />}
          </button>

          {healthOpen && (
            <div className="mt-[17px] flex flex-col gap-[18px]">
              <div className="bg-gold-accent/10 px-[13px] pb-[13px] pt-[11px]">
                <p className="text-[12px] leading-none text-white/50">Account equity</p>
                <p className="mt-[8px] text-[24px] leading-none text-white">{fmtUsd(account.equity)}</p>
                <div className="mt-[18px] flex items-center justify-between border-t border-white/10 pt-[11px] text-[12px] leading-none">
                  <span className="text-white/50">Unrealized P&amp;L</span>
                  <span className={live && live.unrealizedPnl !== 0 ? (live.unrealizedPnl > 0 ? "text-trade-long" : "text-trade-short") : "text-white"}>{fmtUsd(live?.unrealizedPnl ?? 0)}</span>
                </div>
              </div>
              <HealthBar label="Daily Loss" value={`-${fmtUsd(account.dailyLossUsed)}`} used={account.dailyLossUsed} limit={account.dailyLossLimit} fill="bg-trade-blue" track="bg-trade-blue/20" tone="text-trade-blue" />
              <HealthBar label="Max DD" value={`-${fmtUsd(account.maxDdUsed)}`} used={account.maxDdUsed} limit={account.maxDdLimit} fill="bg-trade-short" track="bg-trade-short/20" tone="text-trade-short" />
              <HealthBar label="Profit Target" value={fmtUsd(account.profitMade, 0)} used={account.profitMade} limit={account.profitGoal} fill="bg-trade-long" track="bg-trade-long/20" tone="text-white/50" />
              <Row label="Leverage Used">{live && live.equity > 0 ? (live.grossExposure / live.equity).toFixed(2) : 0}×</Row>
            </div>
          )}
        </div>
      </div>

      <LeverageDialog open={leverageOpen} onClose={() => setLeverageOpen(false)} market={{ ...market, maxLeverage: levCap }} value={leverage} onConfirm={setLevPick} />
    </section>
  );
}