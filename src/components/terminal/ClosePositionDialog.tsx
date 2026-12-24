"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { fmtNum, fmtUsd, shortSym } from "./data";
import { floorToStep, decimalsOf, useMarketRules, type ApiFill, type ApiFunding, type ApiPosition, type OrderPreview } from "./tradingApi";
import { Dialog } from "./ui";

const PCTS = [25, 50, 75, 100] as const;

/**
 * "Close position" popup: how much of the position to close (size or 25 / 50 / 75 / 100 %), at market, reduce-only.
 * onConfirm gets undefined for a full close (the backend closes everything, no dust left) or the partial size as a string.
 */
export function ClosePositionDialog({ position, onClose, onConfirm }: { position: ApiPosition | null; onClose: () => void; onConfirm: (size?: string) => Promise<void> }) {
  return (
    <Dialog open={!!position} onClose={onClose} label="Close position" className="max-w-[380px]">
      {position && <Body key={position.id} p={position} onClose={onClose} onConfirm={onConfirm} />}
    </Dialog>
  );
}

function Body({ p, onClose, onConfirm }: { p: ApiPosition; onClose: () => void; onConfirm: (size?: string) => Promise<void> }) {
  const rules = useMarketRules(p.symbol);
  const full = Number(p.size);
  const step = rules?.sizeStep ?? 0;
  const digits = step > 0 ? decimalsOf(step) : 5;
  const [pct, setPct] = useState<number | null>(100);
  const [text, setText] = useState(String(full));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFull = pct === 100;
  const size = isFull ? full : Number(floorToStep(Number(text) || 0, step));
  const mark = Number(p.markPrice);
  const pnl = (mark - Number(p.entryPrice)) * size * (p.side === "LONG" ? 1 : -1);
  const left = full - size;
  const problem =
    !(size > 0)
      ? "Enter the size to close."
      : size > full + 1e-12
        ? `More than your ${fmtNum(full, digits)} ${shortSym(p.symbol)} position.`
        : !isFull && rules && left > 0 && left < rules.minSize
          ? `The ${fmtNum(left, digits)} ${shortSym(p.symbol)} left would be below the minimum size (${fmtNum(rules.minSize, digits)}). Close 100% instead.`
          : null;

  const pick = (v: number) => {
    setPct(v);
    setText(v === 100 ? String(full) : floorToStep((full * v) / 100, step));
    setError(null);
  };

  const submit = async () => {
    if (problem || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(isFull ? undefined : floorToStep(size, step));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-[20px]">
      <h2 className="text-[16px] text-white">Close position</h2>
      <p className="mt-[4px] text-[12px] text-white/50">
        {p.symbol} · <span className={p.side === "LONG" ? "text-trade-long" : "text-trade-short"}>{p.side === "LONG" ? "Long" : "Short"} {p.leverage}×</span> · {fmtNum(full, digits)} {shortSym(p.symbol)}
      </p>

      <label htmlFor="close-size" className="mt-[18px] block text-[12px] text-white/50">
        Size to close
      </label>
      <div className="mt-[8px] flex h-[46px] items-center gap-[8px] bg-gold-accent/10 px-[12px]">
        <input
          id="close-size"
          inputMode="decimal"
          autoFocus
          value={text}
          onChange={(e) => {
            if (!/^\d*\.?\d*$/.test(e.target.value)) return;
            setText(e.target.value);
            const v = Number(e.target.value);
            setPct(v >= full ? 100 : null);
            setError(null);
          }}
          className="min-w-0 flex-1 bg-transparent text-[16px] text-white outline-none"
        />
        <button type="button" onClick={() => pick(100)} className="text-[12px] text-gold-accent hover:text-gold-accent/80">
          Max
        </button>
        <span className="text-[12px] text-white/50">{shortSym(p.symbol)}</span>
      </div>

      <div role="radiogroup" aria-label="Share of the position" className="mt-[10px] grid grid-cols-4 gap-[6px]">
        {PCTS.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={pct === v} onClick={() => pick(v)} className={cn("h-[32px] text-[12px] transition-colors", pct === v ? "bg-gold-accent/20 text-white" : "bg-white/[0.04] text-white/60 hover:text-white")}>
            {v}%
          </button>
        ))}
      </div>

      <dl className="mt-[16px] flex flex-col gap-[9px] text-[12px]">
        <div className="flex justify-between">
          <dt className="text-white/50">Closing</dt>
          <dd className="text-white">
            {fmtNum(size, digits)} {shortSym(p.symbol)} · {fmtUsd(size * mark)}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-white/50">Est. P&amp;L at mark</dt>
          <dd className={pnl >= 0 ? "text-trade-long" : "text-trade-short"}>{fmtUsd(pnl)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-white/50">Left open</dt>
          <dd className="text-white">{isFull || left <= 0 ? "—" : `${fmtNum(left, digits)} ${shortSym(p.symbol)}`}</dd>
        </div>
      </dl>
      <p className="mt-[10px] text-[11px] text-white/40">Closes at market price (reduce-only). The fill can differ slightly from the mark.</p>

      {(problem && text !== "") || error ? (
        <p role="alert" className="mt-[10px] text-[12px] text-trade-short">
          {error ?? problem}
        </p>
      ) : null}

      <div className="mt-[18px] grid grid-cols-2 gap-[10px]">
        <button type="button" onClick={onClose} className="h-[42px] bg-white/[0.06] text-[13px] text-white hover:bg-white/10">
          Cancel
        </button>
        <button type="button" onClick={() => void submit()} disabled={!!problem || busy} className="h-[42px] bg-trade-short text-[13px] text-white hover:bg-trade-short/90 disabled:cursor-not-allowed disabled:opacity-40">
          {busy ? "Closing…" : isFull ? "Close 100%" : `Close ${fmtNum(size, digits)}`}
        </button>
      </div>
    </div>
  );
}

/**
 * "Close all positions" popup: what closing everything at market would roughly mean before the trader confirms.
 * Net = P&L at mark - entry fees already paid (opening fills of each position) - estimated closing fee (server preview) + settled funding.
 */
export function CloseAllDialog({
  open,
  accountId,
  positions,
  fills,
  funding,
  onClose,
  onConfirm,
}: {
  open: boolean;
  accountId: string;
  positions: ApiPosition[];
  fills: ApiFill[];
  funding: ApiFunding[];
  onClose: () => void;
  /** Sends the closes; resolves to an error text for positions that did not close, or null. */
  onConfirm: () => Promise<string | null>;
}) {
  return (
    <Dialog open={open} onClose={onClose} label="Close all positions" className="max-w-[470px]">
      {open && <CloseAllBody accountId={accountId} positions={positions} fills={fills} funding={funding} onClose={onClose} onConfirm={onConfirm} />}
    </Dialog>
  );
}

function CloseAllBody({ accountId, positions, fills, funding, onClose, onConfirm }: Omit<Parameters<typeof CloseAllDialog>[0], "open">) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closeFee, setCloseFee] = useState<number | null>(null);

  // Server estimate of each closing order's fee (reduce-only market, opposite side, full size)
  const key = positions.map((p) => `${p.symbol}:${p.side}:${p.size}`).join("|");
  useEffect(() => {
    let alive = true;
    setCloseFee(null);
    Promise.all(
      positions.map((p) =>
        api<OrderPreview>(`/trading/accounts/${accountId}/orders/preview`, {
          method: "POST",
          body: { symbol: p.symbol, side: p.side === "LONG" ? "SELL" : "BUY", type: "MARKET", size: p.size, leverage: p.leverage, reduceOnly: true },
        }),
      ),
    )
      .then((ps) => alive && setCloseFee(ps.reduce((s, x) => s + Number(x.estimatedFee ?? NaN), 0)))
      .catch(() => alive && setCloseFee(NaN));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-estimate only when the set of positions changes
  }, [accountId, key]);

  const since = (p: ApiPosition, iso: string) => !p.openedAt || iso >= p.openedAt;
  const pnl = positions.reduce((s, p) => s + Number(p.unrealizedPnl), 0);
  const entryFees = positions.reduce(
    (s, p) => s + fills.filter((f) => f.symbol === p.symbol && f.side === (p.side === "LONG" ? "BUY" : "SELL") && since(p, f.createdAt)).reduce((a, f) => a + Number(f.fee), 0),
    0,
  );
  const settled = positions.reduce((s, p) => s + funding.filter((f) => f.symbol === p.symbol && since(p, f.time)).reduce((a, f) => a + Number(f.amount ?? 0), 0), 0);
  const feeKnown = closeFee !== null && Number.isFinite(closeFee);
  const net = pnl - entryFees - (feeKnown ? closeFee! : 0) + settled;
  const n = positions.length;

  const submit = async () => {
    setBusy(true);
    setError(null);
    const problem = await onConfirm();
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  };

  return (
    <div className="px-[28px] pb-[28px] pt-[26px]">
      <div className="flex items-start justify-between gap-[16px]">
        <div>
          <h2 className="text-[24px] leading-[1.2] text-white">Close all positions</h2>
          <p className="mt-[10px] text-[13px] text-white/60">Close with a reduce-only market order and 0.5% price protection.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-[32px] w-[32px] shrink-0 items-center justify-center bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white">
          <X aria-hidden className="h-[16px] w-[16px]" />
        </button>
      </div>
      <p className="mt-[28px] text-[13px] leading-[1.6] text-white/60">
        This sends a separate closing order for each of your {n} open position{n === 1 ? "" : "s"}. Filled orders cannot be undone.
      </p>
      <dl className="mt-[18px] flex flex-col gap-[14px] text-[14px]">
        <div className="flex justify-between gap-[12px]">
          <dt className="text-white/60">P&amp;L at mark · before fees</dt>
          <dd className="text-white">{fmtUsd(pnl)}</dd>
        </div>
        <div className="flex justify-between gap-[12px]">
          <dt className="text-white/60">Entry fees · already paid</dt>
          <dd className="text-white">{fmtUsd(-entryFees, 4)}</dd>
        </div>
        <div className="flex justify-between gap-[12px]">
          <dt className="text-white/60">Estimated closing fee</dt>
          <dd className="text-white">{closeFee === null ? "…" : feeKnown ? fmtUsd(-closeFee!, 4) : "—"}</dd>
        </div>
        {settled !== 0 && (
          <div className="flex justify-between gap-[12px]">
            <dt className="text-white/60">Settled funding</dt>
            <dd className="text-white">{fmtUsd(settled, 4)}</dd>
          </div>
        )}
      </dl>
      <div className="mt-[18px] flex items-center justify-between gap-[12px] border-t border-white/10 pt-[18px]">
        <span className="text-[14px] text-white/60">Estimated net P&amp;L</span>
        <span className={cn("text-[26px] leading-none", net >= 0 ? "text-trade-long" : "text-trade-short")}>{fmtUsd(net)}</span>
      </div>
      <p className="mt-[22px] text-[13px] leading-[1.6] text-white/60">
        Net result for the size you close, including its entry fees and settled funding{feeKnown ? "" : " (closing fee not available, not included)"}. The final result depends on the fill price.
      </p>
      {error && (
        <p role="alert" className="mt-[12px] text-[12px] text-trade-short">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => void submit()}
        disabled={busy || n === 0}
        className="mt-[22px] flex h-[46px] w-full items-center justify-between border border-white/10 bg-white/[0.02] pl-[16px] pr-[6px] text-[14px] text-white transition-colors hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Closing…" : "Close all positions"}
        <span aria-hidden className="flex h-[32px] w-[32px] items-center justify-center bg-gold-accent text-white">
          <ArrowUpRight className="h-[16px] w-[16px]" />
        </span>
      </button>
    </div>
  );
}
