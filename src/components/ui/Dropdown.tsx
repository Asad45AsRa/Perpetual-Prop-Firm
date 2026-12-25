"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type DropdownOption<T extends string = string> = { value: T; label: string };

/**
 * Dark/gold dropdown that replaces the browser's native <select> list.
 * The menu is portalled with fixed positioning so scrolling panels never clip it.
 */
export function Dropdown<T extends string>({
  value,
  options,
  onChange,
  label,
  id,
  className,
  buttonClassName,
  chevronClassName,
}: {
  value: T;
  options: readonly DropdownOption<T>[];
  onChange: (v: T) => void;
  /** Accessible name. */
  label: string;
  id?: string;
  className?: string;
  buttonClassName?: string;
  chevronClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; minWidth: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = options.find((o) => o.value === value);

  useLayoutEffect(() => {
    if (!open) return;
    const r = btn.current!.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < Math.min(240, options.length * 30 + 10) && r.top > window.innerHeight - r.bottom;
    setPos({ left: r.left, top: up ? r.top - 4 : r.bottom + 4, minWidth: r.width, up });
    const close = () => setOpen(false);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open, options.length]);

  useLayoutEffect(() => {
    if (open && pos) list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
  }, [open, pos]);

  const shut = () => {
    setOpen(false);
    btn.current?.focus();
  };

  const onListKey = (e: KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      shut();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      items[e.key === "Home" ? 0 : items.length - 1]?.focus();
    }
  };

  return (
    <span className={cn("relative inline-flex", className)}>
      <button
        ref={btn}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn("flex h-full w-full cursor-pointer items-center justify-between gap-[6px] text-left text-white outline-none focus-visible:ring-1 focus-visible:ring-gold-accent", buttonClassName)}
      >
        <span className="truncate">{current?.label}</span>
        <ChevronDown aria-hidden className={cn("h-[12px] w-[12px] shrink-0 text-white/60 transition-transform", open && "rotate-180", chevronClassName)} />
      </button>
      {open &&
        pos &&
        createPortal(
          <>
            <div aria-hidden className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
            <ul
              ref={list}
              role="listbox"
              aria-label={label}
              onKeyDown={onListKey}
              style={{ left: pos.left, top: pos.top, minWidth: pos.minWidth, transform: pos.up ? "translateY(-100%)" : undefined }}
              className="gold-scroll fixed z-[61] max-h-[240px] overflow-y-auto border-[0.57px] border-white/[0.1] bg-[#0A0A0A] [.terminal-theme_&]:[background:linear-gradient(rgb(var(--accent,153_128_74)/0.06),rgb(var(--accent,153_128_74)/0.06)),#0F0F0F] shadow-[0_12px_32px_rgba(0,0,0,0.5)]"
            >
              {options.map((o) => (
                <li key={o.value} className="[&:first-child>button]:border-t-0">
                  <button
                    type="button"
                    role="option"
                    aria-selected={o.value === value}
                    onClick={() => {
                      onChange(o.value);
                      shut();
                    }}
                    className={cn(
                      // Account-picker look: rows split by hairlines, the selected row lightly tinted
                      "w-full whitespace-nowrap border-t border-white/[0.16] px-[12px] py-[9px] text-left text-[13px] text-white outline-none hover:bg-white/[0.03] focus:bg-white/[0.03]",
                      o.value === value && "bg-gold-accent/10 hover:bg-gold-accent/10",
                    )}
                  >
                    {o.label}
                  </button>
                </li>
              ))}
            </ul>
          </>,
          document.body,
        )}
    </span>
  );
}
