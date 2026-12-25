"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { getMarketLogo } from "./data";

/** Figma: 14px box, white/20 outline; checked = gold fill with a black tick. */
export function Checkbox({
  checked,
  onChange,
  label,
  className,
  size = "text-[12px]",
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  className?: string;
  size?: string;
}) {
  return (
    <label className={cn("flex cursor-pointer select-none items-center gap-[7px] text-white/50", size, className)}>
      <span className="relative h-[14px] w-[14px] shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 cursor-pointer appearance-none rounded-[3px] border border-white/20 checked:border-gold-accent checked:bg-gold-accent focus-visible:outline focus-visible:outline-1 focus-visible:outline-gold-accent"
        />
        <Check aria-hidden className="pointer-events-none absolute inset-0 m-auto hidden h-[10px] w-[10px] text-black peer-checked:block" strokeWidth={3} />
      </span>
      {label}
    </label>
  );
}

/** Figma pill group: gold-tinted track, selected pill white text on a stronger gold tint. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  itemClassName,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
  itemClassName?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex items-center gap-[4px] bg-gold-accent/10 p-[6px]", className)}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          onClick={() => onChange(o)}
          className={cn(
            "flex h-[22px] items-center justify-center px-[9px] text-[12px] leading-none transition-colors",
            o === value ? "bg-gold-accent/15 text-white" : "text-white/30 hover:text-white/60",
            itemClassName,
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/** Panel header tabs (Order Book / Trades, Market / Limit): gold label + gold underline on the active tab. */
export function PanelTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex h-[43px] border-b border-white/[0.06] bg-gold-accent/10">
      {tabs.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          aria-selected={t === value}
          onClick={() => onChange(t)}
          className={cn(
            "flex-1 border-b text-[12px] leading-none transition-colors",
            t === value ? "border-gold-accent text-gold-accent" : "border-transparent text-white/50 hover:text-white/80",
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/** Figma account-bar gauge: 48px ring, dark track, coloured arc from 12 o'clock. */
/** value = share of the limit used (0-100) = how much of the circle fills; text = what the centre shows (default value%). */
export function Ring({ value, color, label, text }: { value: number; color: string; label: string; text?: string }) {
  const r = 21;
  const c = 2 * Math.PI * r;
  // A sliver stays visible at 0% so the gauge colour still reads (Figma shows a small cap).
  const shown = Math.min(100, Math.max(value, 2));
  return (
    <div className="flex items-center gap-[8px]">
      <div className="relative h-[48px] w-[48px] shrink-0">
        <svg viewBox="0 0 48 48" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="24" cy="24" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4.5" />
          <circle cx="24" cy="24" r={r} fill="none" stroke={color} strokeWidth="4.5" strokeDasharray={`${(shown / 100) * c} ${c}`} />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[10px] text-white">{text ?? `${Math.round(value)}%`}</span>
      </div>
      <span className="whitespace-nowrap text-[10px] leading-[1.3] text-white/50">{label}</span>
    </div>
  );
}

/** Thin vertical divider used between stats (Figma lines at white/10). */
export const Divider = ({ className }: { className?: string }) => <span aria-hidden className={cn("h-[37px] w-px shrink-0 bg-white/10", className)} />;

export const Stat = ({ label, value, big }: { label: string; value: ReactNode; big?: boolean }) => (
  <div className="flex shrink-0 flex-col gap-[6px] whitespace-nowrap leading-none">
    <span className={cn("text-white/50", big ? "text-[12px]" : "text-[10px]")}>{label}</span>
    <span className={cn("uppercase text-white", big ? "text-[14px]" : "text-[12px]")}>{value}</span>
  </div>
);

/** Terminal popup (Figma: #1F1C16 panel = accent/11% over ink, accent/20 border). Native <dialog>: Esc, focus trap and backdrop click close it. */
export function Dialog({ open, onClose, label, className, children }: { open: boolean; onClose: () => void; label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  // A modal <dialog> still lets the wheel scroll the page behind it: lock the page while the popup is open
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className={cn("m-auto w-[calc(100%-32px)] border border-gold-accent/20 [background:linear-gradient(rgb(var(--accent,153_128_74)/0.11),rgb(var(--accent,153_128_74)/0.11)),#0F0F0F] p-0 text-white backdrop:bg-black/70 backdrop:backdrop-blur-[2px]", className)}
    >
      {open && children}
    </dialog>
  );
}

/**
 * Market logo. The backend sends the logo URL plus fallback URLs (same data the admin Market Management page uses).
 * When an image fails to load the next URL is tried; when all of them fail a gold lettered badge is shown.
 * If no icon is passed, the logo registered for the symbol (see data.ts setMarketLogo) is used.
 */
export function MarketIcon({ symbol, icon, fallbacks, size }: { symbol: string; icon?: string; fallbacks?: string[]; size: number }) {
  const known = getMarketLogo(symbol);
  const urls = [icon ?? known?.icon, ...(fallbacks ?? known?.fallbacks ?? [])].filter((u, i, all): u is string => typeof u === "string" && u !== "" && all.indexOf(u) === i);
  // Remember which symbol the failure count belongs to, so a new market always starts with its first URL
  const [failed, setFailed] = useState({ symbol, count: 0 });
  const count = failed.symbol === symbol ? failed.count : 0;
  const src = urls[count];
  if (src)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed({ symbol, count: count + 1 })}
        className="shrink-0 rounded-full object-contain"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span aria-hidden className="flex shrink-0 items-center justify-center rounded-full bg-gold-accent/25 text-white" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {symbol.slice(0, 1)}
    </span>
  );
}

/** On / off switch (TP / SL, Reduce only): gold track when on. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer select-none items-center gap-[8px] text-[12px] text-white">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-[18px] w-[32px] shrink-0 rounded-full border-[0.7px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-accent",
          checked ? "border-gold-accent bg-gold-accent" : "border-white/[0.13] bg-white/[0.06]",
        )}
      >
        <span aria-hidden className={cn("absolute top-[2px] h-[12px] w-[12px] rounded-full transition-[left] duration-150", checked ? "left-[16px] bg-white" : "left-[2px] bg-white/60")} />
      </button>
      {label}
    </label>
  );
}