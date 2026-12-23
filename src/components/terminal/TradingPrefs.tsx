"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog } from "./ui";

/**
 * useState that this tab remembers across a reload (sessionStorage): selected account, market and chart interval survive
 * "Update Now" and F5. Restored after mount so the server render and the first client render match.
 */
export function useTabState<T extends string>(key: string, initial: T, allowed?: readonly T[]): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const saved = sessionStorage.getItem(`perpeye.tab.${key}`);
    if (saved && (!allowed || allowed.includes(saved as T))) setValue(saved as T);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restore once per key
  }, [key]);
  // Saved on change only (never from an effect), so the restore can not be overwritten by the initial value
  const set = useCallback(
    (v: T) => {
      setValue(v);
      sessionStorage.setItem(`perpeye.tab.${key}`, v);
    },
    [key],
  );
  return [value, set];
}

/* ---------------- Terminal colour themes (Figma "Customize Your Terminal") ---------------- */

export const THEMES = [
  { id: "gold", name: "Gold", hex: "#99804A", bar: "bar-gold.png", barMobile: "bar-gold-mobile.png" },
  { id: "teal", name: "Teal", hex: "#1CCAC1", bar: "bar-teal.png", barMobile: "bar-teal-mobile.png" },
  { id: "blue", name: "Blue", hex: "#2671D3", bar: "bar-blue.png", barMobile: "bar-blue-mobile.png" },
  { id: "orange", name: "Orange", hex: "#CD6A3F", bar: "bar-orange.png", barMobile: "bar-orange-mobile.png" },
  { id: "pink", name: "Pink", hex: "#CF5CC1", bar: "bar-pink.png", barMobile: "bar-pink-mobile.png" },
  { id: "grey", name: "Grey", hex: "#474747", bar: "bar-grey.png", barMobile: "bar-grey-mobile.png" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

/** CSS variables for the terminal root: the accent colour behind every `gold-accent` class, and the top-bar images. */
export function themeVars(id: ThemeId): Record<string, string> {
  const t = THEMES.find((x) => x.id === id) ?? THEMES[0];
  const n = parseInt(t.hex.slice(1), 16);
  return {
    "--accent": `${n >> 16} ${(n >> 8) & 255} ${n & 255}`,
    "--bar-desktop": `url(/images/terminal/${t.bar})`,
    "--bar-mobile": `url(/images/terminal/${t.barMobile})`,
  };
}

/* ---------------- Store (this browser only) ---------------- */

export type TradingPrefs = {
  confirmOrders: boolean;
  confirmCancels: boolean;
  hideBalances: boolean;
  animateBook: boolean;
  bookSize: boolean;
  chartClick: boolean;
  chartGrid: boolean;
  chartLog: boolean;
  chartMagnet: boolean;
  bookLayout: "tab" | "stacked" | "large";
  colValue: boolean;
  colMargin: boolean;
  colLossLimit: boolean;
  theme: ThemeId;
};

const DEFAULTS: TradingPrefs = { confirmOrders: true, confirmCancels: true, hideBalances: false, animateBook: true, bookSize: false, chartClick: true, chartGrid: true, chartLog: false, chartMagnet: false, bookLayout: "tab", colValue: true, colMargin: true, colLossLimit: false, theme: "gold" };
const KEY = "perpeye.tradingPrefs";
const listeners = new Set<() => void>();
let cache: TradingPrefs | null = null;

function read(): TradingPrefs {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache!;
}

function write(next: TradingPrefs) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private window / storage blocked: the choice still holds for this visit
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Trading preferences shared by every terminal panel; saved in this browser. */
export function useTradingPrefs() {
  const prefs = useSyncExternalStore(subscribe, read, () => DEFAULTS);
  const set = useCallback(<K extends keyof TradingPrefs>(key: K, value: TradingPrefs[K]) => write({ ...read(), [key]: value }), []);
  return [prefs, set] as const;
}

/** "••••" instead of a balance / P&L figure while "Hide balances and P&L" is on. */
export const useMask = () => {
  const [prefs] = useTradingPrefs();
  return (text: string) => (prefs.hideBalances ? "••••" : text);
};

/* ---------------- Preferences dialog ---------------- */

type BoolPref = { [K in keyof TradingPrefs]: TradingPrefs[K] extends boolean ? K : never }[keyof TradingPrefs];

const ROWS: { key: BoolPref; title: string; text: string }[] = [
  { key: "confirmOrders", title: "Confirm new orders", text: "Review size, price and protection before submitting." },
  { key: "confirmCancels", title: "Confirm cancellations", text: "Review before removing open orders or protection." },
  { key: "hideBalances", title: "Hide balances and P&L", text: "Keep your account figures private on screen." },
  { key: "animateBook", title: "Animate order-book depth", text: "Smooth updates as liquidity changes." },
  { key: "bookSize", title: "Use size when clicking the book", text: "Prefill both the limit price and the row quantity." },
  { key: "chartClick", title: "Click chart to set limit price", text: "Clicking the price chart fills that price into the order form." },
];

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[22px] w-[38px] shrink-0 rounded-full border-[0.7px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-accent",
        checked ? "border-gold-accent bg-gold-accent" : "border-white/[0.13] bg-white/[0.06]",
      )}
    >
      <span aria-hidden className={cn("absolute top-[3px] h-[14px] w-[14px] rounded-full transition-[left] duration-150", checked ? "left-[20px] bg-white" : "left-[3px] bg-white/60")} />
    </button>
  );
}

export function TradingPrefsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [prefs, set] = useTradingPrefs();
  return (
    <Dialog open={open} onClose={onClose} label="Trading preferences" className="max-w-[460px]">
      <div className="max-h-[80vh] overflow-y-auto px-[28px] pb-[24px] pt-[26px]">
        <div className="flex items-start justify-between gap-[16px]">
          <div>
            <h2 className="text-[24px] leading-[1.2] text-white">Trading preferences</h2>
            <p className="mt-[8px] text-[13px] text-white/50">Your preferences stay on this device.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-[32px] w-[32px] shrink-0 items-center justify-center bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white">
            <X aria-hidden className="h-[16px] w-[16px]" />
          </button>
        </div>
        <ul className="mt-[18px] flex flex-col">
          {ROWS.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-[24px] py-[12px]">
              <div>
                <p className="text-[14px] text-white">{r.title}</p>
                <p className="mt-[3px] text-[12px] leading-[1.4] text-white/50">{r.text}</p>
              </div>
              <Toggle checked={prefs[r.key]} onChange={(v) => set(r.key, v)} label={r.title} />
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

const COLUMN_ROWS = [
  { key: "colValue", title: "Position value" },
  { key: "colMargin", title: "Margin used" },
  { key: "colLossLimit", title: "Account loss-limit prices" },
] as const;

/** Positions table settings (gear in the positions panel): which optional columns are shown. Saved on this device. */
export function PositionColumnsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [prefs, set] = useTradingPrefs();
  return (
    <Dialog open={open} onClose={onClose} label="Position columns" className="max-w-[460px]">
      <div className="px-[28px] pb-[24px] pt-[26px]">
        <div className="flex items-start justify-between gap-[16px]">
          <div>
            <h2 className="text-[24px] leading-[1.2] text-white">Position columns</h2>
            <p className="mt-[8px] text-[13px] text-white/50">Choose the information shown beside your positions.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-[32px] w-[32px] shrink-0 items-center justify-center bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white">
            <X aria-hidden className="h-[16px] w-[16px]" />
          </button>
        </div>
        <ul className="mt-[18px] flex flex-col">
          {COLUMN_ROWS.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-[24px] py-[12px]">
              <p className="text-[14px] text-white">{r.title}</p>
              <Toggle checked={prefs[r.key]} onChange={(v) => set(r.key, v)} label={r.title} />
            </li>
          ))}
        </ul>
        <p className="mt-[12px] text-[12px] leading-[1.5] text-white/50">
          Loss-limit prices are estimates for a single position, assuming other prices stay unchanged. Account equity is the enforced limit.
        </p>
      </div>
    </Dialog>
  );
}

/** Colour picker: choose a swatch, Confirm applies it to the whole terminal (saved in this browser). */
export function ThemeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [prefs, set] = useTradingPrefs();
  const [pick, setPick] = useState<ThemeId>(prefs.theme);
  useEffect(() => {
    if (open) setPick(prefs.theme);
  }, [open, prefs.theme]);
  return (
    <Dialog open={open} onClose={onClose} label="Customize your terminal" className="max-w-[420px]">
      <div className="px-[28px] pb-[24px] pt-[26px] text-center">
        <h2 className="text-[22px] leading-[1.2] text-white">Customize Your Terminal</h2>
        <p className="mx-auto mt-[8px] max-w-[280px] text-[13px] leading-[1.45] text-white/50">Personalize terminal colors to match your trading setup and visual preference.</p>
        <div role="radiogroup" aria-label="Terminal colour" className="mt-[20px] flex justify-center gap-[10px]">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={pick === t.id}
              aria-label={t.name}
              onClick={() => setPick(t.id)}
              style={{ backgroundColor: t.hex }}
              className={cn("flex h-[32px] w-[32px] items-center justify-center rounded-full transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white", pick === t.id && "ring-2 ring-white/80 ring-offset-2 ring-offset-[#1E1B15]")}
            >
              {pick === t.id && <Check aria-hidden className="h-[16px] w-[16px] text-white" strokeWidth={2.5} />}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            set("theme", pick);
            onClose();
          }}
          className="mt-[24px] flex h-[42px] w-full items-center justify-center bg-[linear-gradient(90deg,#FFFFFF_6.863%,rgb(var(--accent))_88.235%)] text-[14px] text-ink transition-opacity hover:opacity-90"
        >
          Confirm
        </button>
      </div>
    </Dialog>
  );
}

/* ---------------- Confirm dialog ---------------- */

type Ask = { title: string; body: ReactNode; confirm: string; danger?: boolean };

/**
 * `ask(...)` resolves true / false from a small confirm dialog; render `dialog` once in the component.
 * With `skip` true (the matching preference is off) it resolves true at once.
 */
export function useConfirm() {
  const [req, setReq] = useState<Ask | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const ask = useCallback((a: Ask, skip = false) => {
    if (skip) return Promise.resolve(true);
    setReq(a);
    return new Promise<boolean>((res) => (resolver.current = res));
  }, []);
  const done = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setReq(null);
  };
  const dialog = (
    <Dialog open={!!req} onClose={() => done(false)} label={req?.title ?? "Confirm"} className="max-w-[400px]">
      {req && (
        <div className="px-[22px] pb-[20px] pt-[20px]">
          <h2 className="text-[18px] text-white">{req.title}</h2>
          <div className="mt-[12px] text-[13px] leading-[1.5] text-white/70">{req.body}</div>
          <div className="mt-[20px] flex justify-end gap-[10px]">
            <button type="button" onClick={() => done(false)} className="h-[38px] bg-white/[0.06] px-[16px] text-[13px] text-white hover:bg-white/10">
              Back
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => done(true)}
              className={cn("h-[38px] px-[16px] text-[13px]", req.danger ? "bg-trade-short text-white hover:bg-trade-short/90" : "bg-[linear-gradient(90deg,#FFFFFF_6.863%,rgb(var(--accent))_88.235%)] text-ink")}
            >
              {req.confirm}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
  return { ask, dialog };
}
