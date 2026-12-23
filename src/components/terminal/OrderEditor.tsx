"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Dropdown } from "@/components/ui/Dropdown";
import { fmtNum, shortSym } from "./data";
import { Plus, X } from "lucide-react";
import {
  cancelOrder,
  errorText,
  modifyOrder,
  placeOrder,
  type ApiOrder,
  type ApiPosition,
  decimalsOf,
  useMarketRules,
} from "./tradingApi";
import { useConfirm, useTradingPrefs } from "./TradingPrefs";

const field =
  "h-[34px] w-[120px] bg-[rgba(15,15,15,0.5)] px-[10px] text-[13px] text-white outline-none placeholder:text-white/30";
const decimal = /^\d*\.?\d*$/;
const btn =
  "h-[34px] px-[14px] text-[12px] disabled:cursor-not-allowed disabled:opacity-40";

type Exec = "MARKET" | "LIMIT";
type Leg = { exec: Exec; trigger: string; limit: string };
const legOf = (o?: ApiOrder): Leg => ({
  exec: o?.exitExecution === "LIMIT" ? "LIMIT" : "MARKET",
  trigger: o?.triggerPrice ? String(+o.triggerPrice) : "",
  limit: o?.limitPrice ? String(+o.limitPrice) : "",
});

function Frame({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      role="group"
      aria-label={title}
      className="border-b border-white/[0.06] bg-black/20 px-[21px] py-[12px]"
    >
      <div className="mb-[10px] flex items-center justify-between">
        <p className="text-[13px] text-white">{title}</p>
        <button
          type="button"
          onClick={onClose}
          className="text-[12px] text-white/50 hover:text-white"
        >
          Close
        </button>
      </div>
      {children}
    </div>
  );
}

/**
 * TP / SL of an open position: add, edit or remove legs. Each leg closes the whole position (size empty / 100%) or a part of it.
 * Partial legs of one kind together may not exceed the position; a whole-position leg must be the only one of its kind (server rule).
 * Server-side OCO: a triggered stop loss cancels the take profits; a filled take profit keeps the stop loss, resized to what is left.
 * An edit that keeps the size scope goes through PATCH (validated first, so an invalid edit keeps the old leg); switching between
 * whole-position and partial cancels the old leg and places a new one.
 */
type EditLeg = Leg & { key: string; kind: "TP" | "SL"; pct: string; old?: ApiOrder };
const MAX_LEGS = 10; // backend maxExitLegsPerPosition default
let legSeq = 0;

export function ProtectionEditor({
  accountId,
  position,
  exits,
  onDone,
  onClose,
}: {
  accountId: string;
  position: ApiPosition;
  exits: ApiOrder[];
  onDone: () => void;
  onClose: () => void;
}) {
  const posSize = Number(position.size);
  const rules = useMarketRules(position.symbol);
  const step = rules?.sizeStep ?? 0;
  const pctOf = (o: ApiOrder) => (o.closePosition ? "" : String(+(((Number(o.size) - Number(o.filledSize)) / posSize) * 100).toFixed(2)));
  const fromOrder = (o: ApiOrder): EditLeg => ({ ...legOf(o), key: o.id, kind: o.type === "TAKE_PROFIT" ? "TP" : "SL", pct: pctOf(o), old: o });
  const blank = (kind: "TP" | "SL"): EditLeg => ({ exec: "MARKET", trigger: "", limit: "", pct: "", kind, key: `new-${++legSeq}` });
  const initial = () => {
    const legs = exits.filter((o) => o.type === "TAKE_PROFIT" || o.type === "STOP_LOSS").map(fromOrder);
    for (const k of ["TP", "SL"] as const) if (!legs.some((l) => l.kind === k)) legs.push(blank(k));
    return legs;
  };
  const [legs, setLegs] = useState<EditLeg[]>(initial);
  // Server state changed (saved, filled, cancelled elsewhere): rebuild the rows from the live orders
  const signature = exits.map((o) => [o.id, o.size, o.filledSize, o.triggerPrice, o.limitPrice, o.exitExecution].join(":")).join("|");
  const [seen, setSeen] = useState(signature);
  if (seen !== signature) {
    setSeen(signature);
    setLegs(initial());
  }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [prefs] = useTradingPrefs();
  const { ask, dialog } = useConfirm();
  const long = position.side === "LONG";
  const mark = Number(position.markPrice);

  /** Quantity of a leg: null = whole position. Rounded down to the market size step. */
  const qtyOf = (l: EditLeg): number | null => {
    // Untouched existing leg: keep its exact size (the shown % is rounded)
    if (l.old && !l.old.closePosition && l.pct === pctOf(l.old)) return Number(l.old.size) - Number(l.old.filledSize);
    const p = Number(l.pct);
    if (!l.pct || p >= 100) return null;
    const raw = (posSize * p) / 100;
    return step > 0 ? Math.floor(raw / step + 1e-9) * step : raw;
  };
  const qtyText = (q: number) => q.toFixed(step > 0 ? decimalsOf(step) : 8);

  const check = (l: EditLeg) => {
    if (!l.trigger) return null;
    const t = Number(l.trigger);
    if (!(t > 0)) return `${l.kind}: enter a trigger above 0.`;
    const above = (l.kind === "TP") === long;
    if (above ? t <= mark : t >= mark) return `${l.kind}: the trigger must be ${above ? "above" : "below"} the mark price (${fmtNum(mark)}) for a ${long ? "long" : "short"}.`;
    if (l.exec === "LIMIT" && !(Number(l.limit) > 0)) return `${l.kind}: a limit exit needs a limit price.`;
    if (l.pct && !(Number(l.pct) > 0)) return `${l.kind}: size must be above 0%.`;
    const q = qtyOf(l);
    if (q !== null && !(q > 0)) return `${l.kind}: ${l.pct}% is smaller than the minimum size step.`;
    return null;
  };
  const active = legs.filter((l) => l.trigger);
  const kindProblems = (["TP", "SL"] as const).flatMap((k) => {
    const mine = active.filter((l) => l.kind === k);
    if (mine.length > 1 && mine.some((l) => qtyOf(l) === null)) return [`${k}: with more than one ${k}, give each a size below 100%.`];
    const sum = mine.reduce((s, l) => s + (qtyOf(l) ?? 0), 0);
    return sum > posSize + 1e-12 ? [`${k}: sizes add up to more than the position.`] : [];
  });
  const problems = [...(active.map(check).filter(Boolean) as string[]), ...kindProblems];

  const update = (key: string, patch: Partial<EditLeg>) => setLegs((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => setLegs((ls) => ls.filter((l) => l.key !== key));

  const place = (l: EditLeg) => {
    const q = qtyOf(l);
    return placeOrder(accountId, {
      symbol: position.symbol,
      side: long ? "SELL" : "BUY",
      type: l.kind === "TP" ? "TAKE_PROFIT" : "STOP_LOSS",
      ...(q === null ? { closePosition: true } : { size: qtyText(q) }),
      reduceOnly: true,
      triggerPrice: l.trigger,
      exitExecution: l.exec,
      ...(l.exec === "LIMIT" ? { limitPrice: l.limit } : {}),
      leverage: position.leverage,
    });
  };

  const save = async () => {
    const kept = new Set(active.filter((l) => l.old).map((l) => l.old!.id));
    const removed = exits.filter((o) => (o.type === "TAKE_PROFIT" || o.type === "STOP_LOSS") && !kept.has(o.id));
    if (
      removed.length &&
      !(await ask({ title: "Remove protection?", body: `${removed.length} take-profit / stop-loss order${removed.length > 1 ? "s" : ""} on this position will be cancelled.`, confirm: "Remove", danger: true }, !prefs.confirmCancels))
    )
      return;
    setBusy(true);
    setMsg(null);
    const done: string[] = [];
    const failed: string[] = [];
    const run = async (label: string, f: () => Promise<unknown>) => {
      try {
        await f();
        done.push(label);
      } catch (e) {
        failed.push(`${label.split(" ")[0]}: ${errorText(e)}`);
      }
    };
    // Order matters for the "sizes together" rule: free size first (removals, shrinking edits), then grow and add.
    for (const o of removed) await run(`${o.type === "TAKE_PROFIT" ? "TP" : "SL"} removed`, () => cancelOrder(accountId, o.id));
    const edits = active.filter((l) => l.old).map((l) => {
      const o = l.old!;
      const prev = legOf(o);
      const q = qtyOf(l);
      const oldQ = o.closePosition ? null : Number(o.size) - Number(o.filledSize);
      const scopeChanged = (q === null) !== o.closePosition;
      const sizeChanged = !scopeChanged && q !== null && Math.abs(q - oldQ!) > 1e-12;
      const priceChanged = prev.exec !== l.exec || prev.trigger !== l.trigger || (l.exec === "LIMIT" && prev.limit !== l.limit);
      return { l, o, q, scopeChanged, sizeChanged, priceChanged, delta: (q ?? posSize) - (oldQ ?? posSize) };
    });
    for (const e of edits.filter((x) => x.scopeChanged || x.sizeChanged || x.priceChanged).sort((a, b) => a.delta - b.delta)) {
      if (e.scopeChanged)
        await run(`${e.l.kind} replaced`, async () => {
          await cancelOrder(accountId, e.o.id);
          await place(e.l);
        });
      else
        await run(`${e.l.kind} updated`, () =>
          modifyOrder(accountId, e.o.id, {
            triggerPrice: e.l.trigger,
            exitExecution: e.l.exec,
            ...(e.l.exec === "LIMIT" ? { limitPrice: e.l.limit } : {}),
            ...(e.sizeChanged ? { size: qtyText(e.q!) } : {}),
          }),
        );
    }
    for (const l of active.filter((x) => !x.old)) await run(`${l.kind} added`, () => place(l));
    setBusy(false);
    onDone();
    setMsg(
      failed.length
        ? { ok: false, text: `${done.length ? `${done.join(", ")}. ` : ""}Not saved: ${failed.join(" ")}` }
        : { ok: true, text: done.length ? `${done.join(", ")}.` : "Nothing changed." },
    );
  };

  const row = (l: EditLeg) => {
    const q = qtyOf(l);
    return (
      <div key={l.key} className="flex flex-wrap items-center gap-[8px] text-[12px] text-white/60">
        <span className={cn("w-[22px]", l.kind === "TP" ? "text-trade-long" : "text-trade-short")}>{l.kind}</span>
        <input aria-label={`${l.kind} trigger price`} inputMode="decimal" placeholder="Trigger price" value={l.trigger} onChange={(e) => decimal.test(e.target.value) && update(l.key, { trigger: e.target.value })} className={cn(field, "w-[150px]")} />
        <div className="flex items-center bg-[rgba(15,15,15,0.5)] pr-[8px]">
          <input aria-label={`${l.kind} size, percent of position`} inputMode="decimal" placeholder="100" value={l.pct} onChange={(e) => decimal.test(e.target.value) && update(l.key, { pct: e.target.value })} className={cn(field, "w-[56px] bg-transparent pr-[2px] text-right")} />
          <span className="text-white/40">%</span>
        </div>
        <span className="w-[96px] text-[11px] text-white/40">{q === null ? "Whole position" : `${qtyText(q)} ${shortSym(position.symbol)}`}</span>
        <Dropdown
          label={`${l.kind} execution`}
          value={l.exec}
          onChange={(exec) => update(l.key, { exec })}
          options={[{ value: "MARKET", label: "Market exit" }, { value: "LIMIT", label: "Limit exit" }] as const}
          className="h-[34px]"
          buttonClassName="bg-gold-accent/10 px-[8px] text-[12px]"
        />
        {l.exec === "LIMIT" && (
          <input aria-label={`${l.kind} limit price`} inputMode="decimal" placeholder={long ? "Min sell price" : "Max buy price"} value={l.limit} onChange={(e) => decimal.test(e.target.value) && update(l.key, { limit: e.target.value })} className={field} />
        )}
        <button type="button" onClick={() => remove(l.key)} aria-label={`Remove this ${l.kind}`} className="flex h-[34px] w-[30px] items-center justify-center text-white/40 hover:text-trade-short">
          <X aria-hidden className="h-[14px] w-[14px]" />
        </button>
      </div>
    );
  };

  const canAdd = legs.length < MAX_LEGS;
  return (
    <>
      {dialog}
      <Frame title={`TP / SL · ${position.symbol} ${long ? "long" : "short"} ${fmtNum(posSize, 5)} · mark ${fmtNum(mark)}`} onClose={onClose}>
        <div className="flex flex-col gap-[8px]">
          {(["TP", "SL"] as const).map((k) => (
            <div key={k} className="flex flex-col gap-[8px]">
              {legs.filter((l) => l.kind === k).map(row)}
              <button type="button" disabled={!canAdd} onClick={() => setLegs((ls) => [...ls, blank(k)])} className="flex w-fit items-center gap-[4px] pl-[30px] text-[12px] text-gold-accent hover:underline disabled:opacity-40 disabled:no-underline">
                <Plus aria-hidden className="h-[12px] w-[12px]" /> Add {k === "TP" ? "take profit" : "stop loss"}
              </button>
            </div>
          ))}
        </div>
        <div className="mt-[10px] flex flex-wrap items-center gap-[12px]">
          <button type="button" disabled={busy || problems.length > 0} onClick={() => void save()} className={cn(btn, "bg-gold-accent text-ink")}>
            {busy ? "Saving…" : "Save TP / SL"}
          </button>
          <span className="text-[11px] text-white/50">
            Size empty or 100% closes the whole position. Split a TP or SL into parts with sizes below 100%. A stop loss that triggers cancels the take profits; a filled take profit keeps the stop loss for what is left.
          </span>
        </div>
        {problems.length > 0 && <p className="mt-[8px] text-[12px] text-trade-short">{problems.join(" ")}</p>}
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={cn("mt-[8px] text-[12px]", msg.ok ? "text-trade-long" : "text-trade-short")}>
            {msg.text}
          </p>
        )}
      </Frame>
    </>
  );
}

/** Edit a resting order's price / trigger / size. The server validates the replacement first: an invalid edit keeps the original order. */
export function RestingOrderEditor({
  accountId,
  order,
  onDone,
  onClose,
}: {
  accountId: string;
  order: ApiOrder;
  onDone: () => void;
  onClose: () => void;
}) {
  const remaining = Number(order.size) - Number(order.filledSize);
  const [limit, setLimit] = useState(
    order.limitPrice ? String(+order.limitPrice) : "",
  );
  const [trigger, setTrigger] = useState(
    order.triggerPrice ? String(+order.triggerPrice) : "",
  );
  const [size, setSize] = useState(
    order.closePosition ? "" : String(+remaining.toFixed(8)),
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const changes = {
    ...(order.limitPrice && Number(limit) !== Number(order.limitPrice)
      ? { limitPrice: limit }
      : {}),
    ...(order.triggerPrice && Number(trigger) !== Number(order.triggerPrice)
      ? { triggerPrice: trigger }
      : {}),
    ...(!order.closePosition && Number(size) !== +remaining.toFixed(8)
      ? { size }
      : {}),
  };
  const invalid = Object.values(changes).some((v) => !(Number(v) > 0));
  const nothing = Object.keys(changes).length === 0;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await modifyOrder(accountId, order.id, changes);
      setMsg({ ok: true, text: "Order updated." });
      onDone();
    } catch (e) {
      setMsg({
        ok: false,
        text: `${errorText(e)} The original order was kept.`,
      });
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame
      title={`Edit ${order.symbol} ${order.side === "BUY" ? "buy" : "sell"} order`}
      onClose={onClose}
    >
      <div className="flex flex-wrap items-end gap-[10px] text-[12px] text-white/60">
        {order.limitPrice && (
          <label className="flex flex-col gap-[4px]">
            Limit price
            <input
              inputMode="decimal"
              value={limit}
              onChange={(e) =>
                decimal.test(e.target.value) && setLimit(e.target.value)
              }
              className={field}
            />
          </label>
        )}
        {order.triggerPrice && (
          <label className="flex flex-col gap-[4px]">
            Trigger price
            <input
              inputMode="decimal"
              value={trigger}
              onChange={(e) =>
                decimal.test(e.target.value) && setTrigger(e.target.value)
              }
              className={field}
            />
          </label>
        )}
        {!order.closePosition && (
          <label className="flex flex-col gap-[4px]">
            Size ({order.symbol})
            <input
              inputMode="decimal"
              value={size}
              onChange={(e) =>
                decimal.test(e.target.value) && setSize(e.target.value)
              }
              className={field}
            />
          </label>
        )}
        <button
          type="button"
          disabled={busy || nothing || invalid}
          onClick={() => void save()}
          className={cn(btn, "bg-gold-accent text-ink")}
        >
          {busy ? "Saving…" : "Save changes"}
        </button>
      </div>
      <p className="mt-[8px] text-[11px] text-white/50">
        The new order is checked first (margin, risk, price rules) and only then
        replaces this one. If it already filled or was cancelled meanwhile,
        nothing changes.
      </p>
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={cn(
            "mt-[8px] text-[12px]",
            msg.ok ? "text-trade-long" : "text-trade-short",
          )}
        >
          {msg.text}
        </p>
      )}
    </Frame>
  );
}
