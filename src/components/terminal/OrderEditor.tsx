"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Dropdown } from "@/components/ui/Dropdown";
import { fmtNum } from "./data";
import {
  cancelOrder,
  errorText,
  modifyOrder,
  placeOrder,
  type ApiOrder,
  type ApiPosition,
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
 * TP / SL of an open position: add, edit or remove. Each leg closes the whole position (OCO, server side).
 * An edit goes through PATCH (validated before the old order is replaced, so an invalid edit keeps the old protection).
 * Switching Market <-> Limit places the new leg first and only then cancels the old one.
 */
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
  const tpOrder = exits.find((o) => o.type === "TAKE_PROFIT");
  const slOrder = exits.find((o) => o.type === "STOP_LOSS");
  const [tp, setTp] = useState<Leg>(legOf(tpOrder));
  const [sl, setSl] = useState<Leg>(legOf(slOrder));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [prefs] = useTradingPrefs();
  const { ask, dialog } = useConfirm();
  const long = position.side === "LONG";
  const mark = Number(position.markPrice);

  const check = (kind: "TP" | "SL", l: Leg) => {
    const t = Number(l.trigger);
    if (!l.trigger) return null;
    if (!(t > 0)) return `${kind}: enter a trigger above 0.`;
    const above = (kind === "TP") === long;
    if (above ? t <= mark : t >= mark)
      return `${kind}: the trigger must be ${above ? "above" : "below"} the mark price (${fmtNum(mark)}) for a ${long ? "long" : "short"}.`;
    if (l.exec === "LIMIT" && !(Number(l.limit) > 0))
      return `${kind}: a limit exit needs a limit price.`;
    return null;
  };
  const problems = [check("TP", tp), check("SL", sl)].filter(
    Boolean,
  ) as string[];

  const saveLeg = async (
    type: "TAKE_PROFIT" | "STOP_LOSS",
    leg: Leg,
    old?: ApiOrder,
  ) => {
    const prev = legOf(old);
    if (!leg.trigger)
      return old ? (await cancelOrder(accountId, old.id), "removed") : null;
    // REG-01: an existing leg is always changed by one atomic replacement (PATCH), including a MARKET <-> LIMIT switch.
    // The server keeps the old protection if the new one is invalid, and keeps its size scope and OCO link.
    if (old) {
      if (
        prev.exec === leg.exec &&
        prev.trigger === leg.trigger &&
        (leg.exec === "MARKET" || prev.limit === leg.limit)
      )
        return null;
      await modifyOrder(accountId, old.id, {
        triggerPrice: leg.trigger,
        exitExecution: leg.exec,
        ...(leg.exec === "LIMIT" ? { limitPrice: leg.limit } : {}),
      });
      return "updated";
    }
    await placeOrder(accountId, {
      symbol: position.symbol,
      side: long ? "SELL" : "BUY",
      type,
      closePosition: true,
      reduceOnly: true,
      triggerPrice: leg.trigger,
      exitExecution: leg.exec,
      ...(leg.exec === "LIMIT" ? { limitPrice: leg.limit } : {}),
      leverage: position.leverage,
    });
    return "added";
  };

  const save = async () => {
    // Preference "Confirm cancellations": removing a TP / SL leg is asked first
    const removing = [
      !tp.trigger && tpOrder && "take profit",
      !sl.trigger && slOrder && "stop loss",
    ].filter(Boolean);
    if (
      removing.length &&
      !(await ask(
        {
          title: "Remove protection?",
          body: `The ${removing.join(" and ")} on this position will be cancelled.`,
          confirm: "Remove",
          danger: true,
        },
        !prefs.confirmCancels,
      ))
    )
      return;
    setBusy(true);
    setMsg(null);
    const done: string[] = [];
    const failed: string[] = [];
    for (const [label, type, leg, old] of [
      ["TP", "TAKE_PROFIT", tp, tpOrder],
      ["SL", "STOP_LOSS", sl, slOrder],
    ] as const) {
      try {
        const r = await saveLeg(type, leg, old);
        if (r) done.push(`${label} ${r}`);
      } catch (e) {
        failed.push(`${label}: ${errorText(e)}`);
      }
    }
    setBusy(false);
    onDone();
    setMsg(
      failed.length
        ? {
            ok: false,
            text: `${done.length ? `${done.join(", ")}. ` : ""}Not saved: ${failed.join(" ")} The previous protection was kept.`,
          }
        : {
            ok: true,
            text: done.length ? `${done.join(", ")}.` : "Nothing changed.",
          },
    );
  };

  const row = (kind: "TP" | "SL", l: Leg, set: (l: Leg) => void) => (
    <div className="flex flex-wrap items-center gap-[8px] text-[12px] text-white/60">
      <span className="w-[22px] text-white">{kind}</span>
      <input
        aria-label={`${kind} trigger price`}
        inputMode="decimal"
        placeholder="Trigger (empty = none)"
        value={l.trigger}
        onChange={(e) =>
          decimal.test(e.target.value) && set({ ...l, trigger: e.target.value })
        }
        className={cn(field, "w-[170px]")}
      />
      <Dropdown
        label={`${kind} execution`}
        value={l.exec}
        onChange={(exec) => set({ ...l, exec })}
        options={[{ value: "MARKET", label: "Market exit" }, { value: "LIMIT", label: "Limit exit" }] as const}
        className="h-[34px]"
        buttonClassName="bg-gold-accent/10 px-[8px] text-[12px]"
      />
      {l.exec === "LIMIT" && (
        <input
          aria-label={`${kind} limit price`}
          inputMode="decimal"
          placeholder={long ? "Min sell price" : "Max buy price"}
          value={l.limit}
          onChange={(e) =>
            decimal.test(e.target.value) && set({ ...l, limit: e.target.value })
          }
          className={field}
        />
      )}
    </div>
  );

  return (
    <>
      {dialog}
      <Frame
        title={`TP / SL · ${position.symbol} ${long ? "long" : "short"} ${fmtNum(Number(position.size), 5)} · mark ${fmtNum(mark)}`}
        onClose={onClose}
      >
        <div className="flex flex-col gap-[8px]">
          {row("TP", tp, setTp)}
          {row("SL", sl, setSl)}
        </div>
        <div className="mt-[10px] flex flex-wrap items-center gap-[12px]">
          <button
            type="button"
            disabled={busy || problems.length > 0}
            onClick={() => void save()}
            className={cn(btn, "bg-gold-accent text-ink")}
          >
            {busy ? "Saving…" : "Save TP / SL"}
          </button>
          <span className="text-[11px] text-white/50">
            Each leg closes the whole position; when one fills the other is
            cancelled. Clear a trigger to remove that leg.
          </span>
        </div>
        {problems.length > 0 && (
          <p className="mt-[8px] text-[12px] text-trade-short">
            {problems.join(" ")}
          </p>
        )}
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
