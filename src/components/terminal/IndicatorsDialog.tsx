"use client";

import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { INDICATORS } from "./indicators";
import { Dialog } from "./ui";

export type IndicatorScope = "all" | "symbol";
const TABS = ["Indicators", "On chart"] as const;

/**
 * Indicators window (layout from the client's reference, terminal colours):
 * tabs "Indicators" / "On chart (n)", setup scope "All symbols" / "This symbol", search, A–Z list.
 */
export function IndicatorsDialog({
  open,
  onClose,
  active,
  onToggle,
  onClear,
  scope,
  onScope,
  symbol,
}: {
  open: boolean;
  onClose: () => void;
  active: Set<string>;
  onToggle: (id: string, on: boolean) => void;
  onClear: () => void;
  scope: IndicatorScope;
  onScope: (s: IndicatorScope) => void;
  symbol: string;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Indicators");
  const [query, setQuery] = useState("");

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? INDICATORS.filter((d) => d.label.toLowerCase().includes(q) || d.id.includes(q)) : INDICATORS;
  }, [query]);
  const onChart = INDICATORS.filter((d) => active.has(d.id));

  return (
    <Dialog open={open} onClose={onClose} label="Indicators" className="max-w-[460px]">
      <div className="flex flex-col gap-[16px] p-[20px]">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] leading-none">Indicators</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-white/60 hover:text-white">
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>

        <div role="tablist" aria-label="Indicator view" className="flex gap-[4px]">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn("h-[34px] px-[12px] text-[12px] transition-colors", tab === t ? "bg-gold-accent/15 text-white" : "text-white/60 hover:text-white")}
            >
              {t === "On chart" ? `On chart (${onChart.length})` : t}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-[10px]">
          <span className="text-[13px] text-white/80">Indicator setup</span>
          <div role="radiogroup" aria-label="Indicator setup" className="flex gap-[2px] bg-gold-accent/10 p-[4px]">
            {(
              [
                ["all", "All symbols"],
                ["symbol", "This symbol"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={scope === v}
                onClick={() => onScope(v)}
                title={v === "symbol" ? `Indicators only for ${symbol}` : "Same indicators on every market"}
                className={cn("h-[28px] px-[12px] text-[12px] transition-colors", scope === v ? "bg-gold-accent/25 text-white" : "text-white/50 hover:text-white/80")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {tab === "Indicators" ? (
          <>
            <label className="flex h-[42px] items-center gap-[8px] border border-white/10 bg-[rgba(15,15,15,0.5)] px-[12px] focus-within:border-gold-accent">
              <Search aria-hidden className="h-[16px] w-[16px] text-white/50" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search…"
                aria-label="Search indicators"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-white/30"
              />
            </label>

            <ul aria-label="Available indicators" className="-mx-[8px] max-h-[340px] overflow-y-auto [scrollbar-color:rgb(var(--accent)/0.5)_transparent] [scrollbar-width:thin]">
              {list.map((d) => {
                const on = active.has(d.id);
                return (
                  <li key={d.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onToggle(d.id, !on)}
                      className={cn("flex w-full items-center gap-[10px] px-[8px] py-[10px] text-left text-[13px] transition-colors hover:bg-white/[0.04]", on ? "text-white" : "text-white/80")}
                    >
                      <span className="flex-1">{d.label}</span>
                      {d.kind === "panel" && <span className="text-[10px] text-white/35">Below chart</span>}
                      {on ? <Check aria-hidden className="h-[14px] w-[14px] text-gold-accent" /> : <span aria-hidden className="w-[14px]" />}
                    </button>
                  </li>
                );
              })}
              {list.length === 0 && <li className="px-[8px] py-[24px] text-center text-[12px] text-white/50">No indicators match “{query}”.</li>}
            </ul>
          </>
        ) : (
          <div>
            {onChart.length === 0 ? (
              <p className="py-[40px] text-center text-[12px] text-white/50">No indicators on the chart yet. Pick one from the Indicators tab.</p>
            ) : (
              <>
                <ul aria-label="Indicators on the chart" className="-mx-[8px] max-h-[340px] overflow-y-auto">
                  {onChart.map((d) => (
                    <li key={d.id} className="flex items-center gap-[10px] px-[8px] py-[10px] text-[13px] text-white">
                      <span aria-hidden className="h-[2px] w-[16px]" style={{ background: d.lines.find((l) => l.color)?.color }} />
                      <span className="flex-1">{d.label}</span>
                      <button type="button" onClick={() => onToggle(d.id, false)} aria-label={`Remove ${d.label}`} className="text-white/50 hover:text-trade-short">
                        <X className="h-[14px] w-[14px]" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={onClear} className="mt-[8px] text-[12px] text-gold-accent hover:underline">
                  Remove all
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
