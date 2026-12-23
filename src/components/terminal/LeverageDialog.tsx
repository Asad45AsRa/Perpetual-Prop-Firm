"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { LEVERAGE_OPTIONS, type Market } from "./data";
import { Dialog } from "./ui";

/** Figma "Leverage Options": big value, 1×–max slider, presets, explainer, Cancel / Confirm. */
export function LeverageDialog({ open, onClose, market, value, onConfirm }: { open: boolean; onClose: () => void; market: Market; value: number; onConfirm: (v: number) => void }) {
  return (
    <Dialog open={open} onClose={onClose} label="Adjust leverage" className="max-w-[359px]">
      {/* Body remounts on each open (Dialog renders children only while open), so the draft starts at the current value. */}
      <Body market={market} value={value} onClose={onClose} onConfirm={onConfirm} />
    </Dialog>
  );
}

function Body({ market, value, onClose, onConfirm }: { market: Market; value: number; onClose: () => void; onConfirm: (v: number) => void }) {
  const [draft, setDraft] = useState(value);
  const max = market.maxLeverage;
  const presets = LEVERAGE_OPTIONS.filter((l) => l <= max);
  const pct = max > 1 ? ((draft - 1) / (max - 1)) * 100 : 100;

  return (
    <div className="px-[16px] pb-[16px] pt-[15px] text-center">
      <p className="text-[12px] uppercase leading-none text-white/50">{market.symbol} / USD - Perpetual</p>
      <h2 className="mt-[9px] text-[20px] leading-[1.3]">Adjust Leverage</h2>
      <p className="mt-[8px] text-[60px] leading-none" aria-live="polite">
        {draft}×
      </p>

      <input
        type="range"
        min={1}
        max={max}
        step={1}
        value={draft}
        onChange={(e) => setDraft(Number(e.target.value))}
        aria-label="Leverage"
        className="mt-[22px] h-[18px] w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:h-[18px] [&::-moz-range-thumb]:w-[18px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-gold-accent [&::-moz-range-thumb]:bg-white [&::-moz-range-track]:h-[3px] [&::-moz-range-track]:bg-white/10 [&::-webkit-slider-runnable-track]:h-[3px] [&::-webkit-slider-runnable-track]:bg-white/10 [&::-webkit-slider-thumb]:-mt-[7.5px] [&::-webkit-slider-thumb]:h-[18px] [&::-webkit-slider-thumb]:w-[18px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-gold-accent [&::-webkit-slider-thumb]:bg-white"
        style={{ backgroundImage: "linear-gradient(90deg,#FFFFFF,rgb(var(--accent)))", backgroundSize: `${pct}% 3px`, backgroundPosition: "left center", backgroundRepeat: "no-repeat" }}
      />

      <div role="radiogroup" aria-label="Leverage presets" className="mx-[12px] mt-[13px] flex gap-[4px] bg-gold-accent/10 p-[7px]">
        {presets.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={draft === l}
            onClick={() => setDraft(l)}
            className={cn("h-[25px] flex-1 text-[12px] transition-colors", draft === l ? "bg-gold-accent/30 text-white" : "bg-gold-accent/10 text-white/50 hover:text-white/80")}
          >
            {l}×
          </button>
        ))}
      </div>

      <p className="mx-auto mt-[14px] max-w-[317px] text-[10px] leading-[1.4] text-white/50">
        This market supports up to {max}× leverage. For the same position size, lower leverage requires more margin. Your account loss limits still apply.
      </p>

      <div className="mt-[18px] flex gap-[10px]">
        <button type="button" onClick={onClose} className="h-[41px] flex-1 bg-white/[0.06] text-[14px] text-white hover:bg-white/[0.1]">
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm(draft);
            onClose();
          }}
          className="h-[41px] flex-1 bg-[linear-gradient(90deg,#FFFFFF_6.863%,rgb(var(--accent))_88.235%)] text-[14px] text-ink hover:opacity-90"
        >
          Confirm {draft}×
        </button>
      </div>
    </div>
  );
}
