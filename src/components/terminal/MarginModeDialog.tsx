"use client";

import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { shortSym } from "./data";
import { Dialog } from "./ui";

// shortcut: the trading engine margins every account as Cross only, so Isolated is shown but cannot be picked; enable it once the backend supports isolated margin.
const MODES = [
  {
    mode: "Cross",
    available: true,
    text: "All positions on this account share its margin as collateral. If the account is liquidated, its balance and any other open positions may be lost. Your account loss limits still apply.",
  },
  {
    mode: "Isolated",
    available: false,
    text: "Limits the risk of each position to the margin given to it. If an isolated position's margin ratio reaches 100%, only that position is liquidated. Not available on prop accounts yet.",
  },
] as const;

/** Hyperliquid style "Margin Mode" popup opened from the order form's margin type button. */
export function MarginModeDialog({ open, onClose, symbol }: { open: boolean; onClose: () => void; symbol: string }) {
  return (
    <Dialog open={open} onClose={onClose} label="Margin mode" className="max-w-[480px]">
      <div className="relative px-[22px] pb-[22px] pt-[24px]">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-[14px] top-[14px] flex h-[30px] w-[30px] items-center justify-center text-white/60 hover:text-white">
          <X className="h-[16px] w-[16px]" />
        </button>
        <h2 className="text-center text-[20px] text-white">{shortSym(symbol)}-USD Margin Mode</h2>
        <div role="radiogroup" aria-label="Margin mode" className="mt-[20px] flex flex-col gap-[12px]">
          {MODES.map((m) => (
            <div
              key={m.mode}
              role="radio"
              aria-checked={m.mode === "Cross"}
              aria-disabled={!m.available}
              className={cn("border px-[14px] py-[12px]", m.available ? "border-gold-accent/40 bg-gold-accent/[0.06]" : "border-white/10 opacity-60")}
            >
              <p className="flex items-center gap-[10px] text-[14px] text-white">
                <span aria-hidden className={cn("flex h-[16px] w-[16px] items-center justify-center border", m.available ? "border-gold-accent bg-gold-accent" : "border-white/25")}>
                  {m.available && <Check className="h-[11px] w-[11px] text-black" strokeWidth={3} />}
                </span>
                {m.mode}
                {!m.available && <span className="ml-auto text-[10px] uppercase tracking-wide text-white/50">Coming soon</span>}
              </p>
              <p className="mt-[8px] text-[11px] leading-[1.45] text-white/55">{m.text}</p>
            </div>
          ))}
        </div>
        <button type="button" onClick={onClose} className="mt-[20px] h-[44px] w-full bg-[linear-gradient(90deg,#FFFFFF_6.863%,rgb(var(--accent))_88.235%)] text-[14px] text-ink hover:opacity-90">
          Confirm
        </button>
      </div>
    </Dialog>
  );
}
