"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { Dialog } from "./ui";

/** True while the user is typing, so single-letter shortcuts never eat their keystrokes. */
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * Terminal keyboard shortcut. `key` is matched case-insensitively; `mod` = Ctrl (or ⌘ on Mac) must be held.
 * Plain-letter shortcuts are skipped while typing or while a dialog is open. Shortcuts never submit an order.
 */
export function useHotkey(key: string, run: () => void, { mod = false } = {}) {
  const ref = useRef(run);
  ref.current = run;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== key.toLowerCase() || mod !== (e.ctrlKey || e.metaKey) || e.altKey) return;
      if (!mod && (typing(e.target) || document.querySelector("dialog[open]"))) return;
      e.preventDefault();
      ref.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [key, mod]);
}

const SHORTCUTS: { label: string; keys: string[] }[] = [
  { label: "Find a market", keys: ["⌘ / Ctrl", "K"] },
  { label: "Buy / Long", keys: ["B"] },
  { label: "Sell / Short", keys: ["S"] },
  { label: "Close a dialog", keys: ["Esc"] },
  { label: "Show shortcuts", keys: ["?"] },
];

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} label="Keyboard shortcuts" className="max-w-[440px]">
      <div className="p-[22px]">
        <div className="flex items-start justify-between gap-[12px]">
          <div>
            <h2 className="text-[20px] text-white">Keyboard shortcuts</h2>
            <p className="mt-[4px] text-[12px] text-white/50">Navigate quickly. Shortcuts never submit an order.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-[30px] w-[30px] shrink-0 items-center justify-center bg-gold-accent/10 text-white/70 hover:text-white">
            <X className="h-[16px] w-[16px]" />
          </button>
        </div>
        <dl className="mt-[18px] flex flex-col gap-[12px]">
          {SHORTCUTS.map((s) => (
            <div key={s.label} className="flex items-center justify-between text-[13px]">
              <dt className="text-white/80">{s.label}</dt>
              <dd className="flex gap-[6px]">
                {s.keys.map((k) => (
                  <kbd key={k} className="min-w-[26px] border border-gold-accent/25 bg-gold-accent/10 px-[7px] py-[3px] text-center font-sans text-[11px] text-white/80">
                    {k}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Dialog>
  );
}
