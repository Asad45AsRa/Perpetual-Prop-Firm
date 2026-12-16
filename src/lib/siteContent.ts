"use client";

import { useEffect, useState } from "react";

/* ───────────────────────── Content shapes (shared by the public site and the admin editor) ───────────────────────── */

export type RulesNode =
  | { t: "h3"; x: string }
  | { t: "p"; x: string }
  | { t: "f"; x: string } // formula or highlighted line
  | { t: "ul"; x: string[] }
  | { t: "ol"; x: string[] }
  | { t: "new"; x: string };

export type RulesSection = { n: string; title: string; nodes: RulesNode[] };
export type RulesItem = { id: string; label: string; sections: RulesSection[] };
export type RulesGroup = { label: string; items: RulesItem[] };

export type RulesContent = { overviewHead: string[]; overviewRows: string[][]; groups: RulesGroup[] };
export type FaqItem = { q: string; a: string };
export type FaqContent = { items: FaqItem[] };

export type ContentKey = "faq" | "rules" | "terms" | "privacy";

// One stored record per key. The public site only ever reads `published`.
export type ContentRecord<T = unknown> = {
  key: ContentKey;
  published: T | null;
  draft: T | null;
  version: number;
  publishedAt: string | null;
  history: { version: number; savedAt: string; savedBy: string; note: string; data: T }[];
};

/* ───────────────────────── Public hook ───────────────────────── */

// Returns the published content for `key`, or `fallback` while loading / when nothing is published yet.
// Calls GET /content/:key -> { data: T | null } (what an admin publishes in Website CMS).
export function useSiteContent<T>(key: ContentKey, fallback: T): T {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const { api } = await import("@/lib/api");
        const res = await api<{ data: T | null }>(`/content/${key}`);
        if (!cancelled) setValue(res.data ?? fallback);
      } catch {
        if (!cancelled) setValue(fallback);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
    // `fallback` is a module-level constant on every call site, so it is intentionally not a dependency
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return value;
}