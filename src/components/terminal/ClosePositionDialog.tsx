"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { fmtNum, fmtUsd, shortSym } from "./data";
import { floorToStep, decimalsOf, useMarketRules, type ApiPosition } from "./tradingApi";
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
