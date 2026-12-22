"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Caps a list at its first `rows` children; the rest scroll inside it.
 * Rows can wrap on small screens, so the cap is measured (bottom of row N) and kept up to date on resize.
 * Usage: const { ref, style, scrolls } = useCapToRows<HTMLUListElement>(3, items.length); <ul ref={ref} style={style} className={scrolls ? "overflow-y-auto" : ""}>
 */
export function useCapToRows<T extends HTMLElement>(rows: number, count: number) {
  const ref = useRef<T>(null);
  const [max, setMax] = useState<number | undefined>();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const last = el.children[rows - 1] as HTMLElement | undefined;
      setMax(el.children.length > rows && last ? last.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop : undefined);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rows, count]);
  return { ref, style: { maxHeight: max }, scrolls: max !== undefined };
}

/** Thin gold scrollbar used by capped lists. */
export const CAPPED_SCROLL = "overflow-y-auto pr-[4px] [scrollbar-color:rgba(184,151,90,0.4)_transparent] [scrollbar-width:thin]";
