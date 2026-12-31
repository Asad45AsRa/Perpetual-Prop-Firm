"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { DASH_ASSETS, type Notification } from "./data";

/** Figma notification glyphs (public/images/affiliate-dashboard/icons/notify); the square behind them is drawn in CSS. */
type Glyph = "doc" | "doc-x" | "shield-check" | "trophy" | "alert" | "lock" | "award";

/**
 * Affiliate notifications ("Perpeye - Affiliate Dashboard Notifications" sheet), by exact title.
 * shortcut: the sheet's own bag / coins / wallet / undo / target / clock / cash / diamond / crown / gift / percent icons are not
 * in the project yet, so the closest existing glyph stands in; swap the value here once the SVGs are added to icons/notify.
 */
const AFFILIATE_GLYPH: Record<string, Glyph> = {
  "New Referral Purchase": "doc",
  "Commission Earned": "shield-check",
  "Commission Available": "shield-check",
  "Commission Reversed": "doc-x",
  "Payout Threshold Reached": "trophy",
  "Payout Requested": "doc",
  "Payout Approved": "shield-check",
  "Payout Completed": "shield-check",
  "AXIS Level Unlocked": "award",
  "ONYX Level Unlocked": "award",
  "APEX Level Unlocked": "trophy",
  "Giveaway Reward Unlocked": "trophy",
  "Commission Rate Updated": "doc",
  "Affiliate Account Suspended": "alert",
};

/** Picks the glyph from the event text, so trader (/trading/notifications) and affiliate feeds share one set. */
function glyphOf(title: string, icon?: string): Glyph {
  if (AFFILIATE_GLYPH[title]) return AFFILIATE_GLYPH[title];
  const t = title.toLowerCase();
  if (/reject|declin|fail/.test(t)) return "doc-x";
  if (/certificate/.test(t) || icon === "certificates") return "award";
  if (/positions? closed|locked/.test(t)) return "lock";
  if (/breach|limit|liquidat|pending/.test(t)) return "alert";
  if (/passed|target reached/.test(t) || icon === "giveaways" || icon === "leaderboard") return "trophy";
  if (/approv|sent|confirm|funded/.test(t) || icon === "commissions") return "shield-check";
  return "doc";
}

/** "2026-12-10T21:04:00Z" -> "5m ago" / "3h ago" / "Dec 10". */
function ago(iso: string) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)}h ago`;
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

type FeedItem = { id: string; icon?: string; kind?: string; title: string; body: string; href: string; time: string; unread?: boolean };
const READ_KEY = "perpeye.notifications.read";
const readIds = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(READ_KEY) ?? "[]");
  } catch {
    return [];
  }
};
const saveRead = (ids: string[]) => {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(ids.slice(-500)));
  } catch {
    // storage blocked: read state lasts for this visit only
  }
};

function NotificationIcon({ glyph }: { glyph: Glyph }) {
  return <Image src={`${DASH_ASSETS}/icons/notify/${glyph}.svg`} alt="" width={32} height={32} unoptimized loading="eager" className="h-full w-full" />;
}

/**
 * Topbar bell + notifications dropdown (Figma "Notifications"): header with Mark all as read, list with unread dots.
 * affiliate: GET /affiliates/notifications (read state saved by the backend).
 * trader:    GET /trading/notifications (the trader's own events: activations, breaches, target reached, payouts);
 *            read state kept in this browser, the events themselves have no read flag.
 */
export function Notifications({ source = "trader" }: { source?: "trader" | "affiliate" } = {}) {
  const queryClient = useQueryClient();
  const feed = useQuery({
    queryKey: ["notifications", source],
    queryFn: () => api<{ items: FeedItem[] }>(source === "affiliate" ? "/affiliates/notifications" : "/trading/notifications"),
    refetchInterval: 60_000,
    retry: false,
  });
  const [read, setRead] = useState<string[]>([]);
  useEffect(() => setRead(readIds()), []);
  const items: (Omit<Notification, "icon"> & { glyph: Glyph })[] = (feed.data?.items ?? []).map((n) => ({
    id: n.id,
    glyph: glyphOf(n.title, n.icon),
    title: n.title,
    body: n.body,
    href: n.href || "#",
    time: ago(n.time),
    unread: source === "affiliate" ? !!n.unread : !read.includes(n.id),
  }));
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const unread = items.filter((n) => n.unread).length;

  // Custom slim scroll indicator (native scrollbar is hidden): thumb top/height as % of the track.
  const listRef = useRef<HTMLUListElement>(null);
  const [thumb, setThumb] = useState<{ top: number; height: number } | null>(null);
  const updateThumb = useCallback(() => {
    const el = listRef.current;
    if (!el || el.scrollHeight <= el.clientHeight + 1) {
      setThumb(null);
      return;
    }
    const height = Math.max(12, (el.clientHeight / el.scrollHeight) * 100);
    const top = (el.scrollTop / (el.scrollHeight - el.clientHeight)) * (100 - height);
    setThumb({ top, height });
  }, []);
  useEffect(() => {
    if (open) updateThumb();
  }, [open, items.length, updateThumb]);

  // Close on outside click / Esc.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markAllRead = () => {
    if (source === "affiliate") {
      void api("/affiliates/notifications/read-all", { method: "POST" }).then(() => queryClient.invalidateQueries({ queryKey: ["notifications", source] }));
      return;
    }
    const next = [...new Set([...read, ...items.map((n) => n.id)])];
    setRead(next);
    saveRead(next);
  };
  const markRead = (id: string) => {
    if (source === "affiliate") {
      void api(`/affiliates/notifications/${id}/read`, { method: "POST" }).then(() => queryClient.invalidateQueries({ queryKey: ["notifications", source] }));
    } else if (!read.includes(id)) {
      const next = [...read, id];
      setRead(next);
      saveRead(next);
    }
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative flex">
      <button
        ref={buttonRef}
        type="button"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={cn("relative h-[41px] w-[41px] transition-opacity hover:opacity-90", open && "opacity-90")}
      >
        <Image src={`${DASH_ASSETS}/icons/bell.svg`} alt="" width={41} height={41} unoptimized className="h-[41px] w-[41px]" />
        {unread > 0 && (
          <span className="absolute -top-[7px] right-[-5px] flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#C71919] px-1 text-[12.5px] leading-none text-white">
            {unread}
          </span>
        )}
      </button>

      <div
        id={panelId}
        role="dialog"
        aria-label="Notifications"
        hidden={!open}
        className="z-30 overflow-hidden bg-[rgba(22,22,24,0.72)] shadow-[0_12px_40px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-[20px] max-sm:fixed max-sm:right-[16px] max-sm:top-[80px] max-sm:w-[calc(100vw-32px)] max-sm:max-w-[300px] sm:absolute sm:right-0 sm:top-[calc(100%+8px)] sm:w-[340px]"
      >
        <div className="relative flex items-center justify-between border-b-[0.7px] border-white/[0.10] bg-white/[0.02] px-[14px] py-[11px] sm:px-[16px] sm:py-[14px]">
          <h2 className="text-[14px] leading-normal text-white">Notifications</h2>
          <button
            type="button"
            onClick={markAllRead}
            disabled={unread === 0}
            className="text-[12px] leading-normal text-gold-accent transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:underline disabled:opacity-40"
          >
            Mark all as read
          </button>
        </div>

        <div className="relative">
        {/* Figma: four rows visible; the rest scroll behind a slim 3px indicator on the right. */}
        <ul
          ref={listRef}
          onScroll={updateThumb}
          className="max-h-[min(70vh,284px)] sm:max-h-[min(70vh,335px)] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((n) => (
            <li key={n.id} className="border-t-[0.7px] border-white/[0.08] first:border-t-0">
              <Link
                href={n.href}
                onClick={() => markRead(n.id)}
                className="flex items-start gap-[10px] px-[14px] py-[10px] sm:gap-[12px] sm:px-[16px] sm:py-[12px] outline-none transition-colors hover:bg-white/[0.05] focus-visible:bg-white/[0.07]"
              >
                {/* Figma: gold square while unread, grey once read */}
                <span
                  className={cn(
                    "mt-[2px] flex h-[30px] w-[30px] shrink-0 border-[0.57px] sm:h-[32px] sm:w-[32px]",
                    n.unread ? "border-[#99804A]/25 bg-[#99804A]/[0.17]" : "border-white/[0.06] bg-white/[0.06]",
                  )}
                >
                  <NotificationIcon glyph={n.glyph} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-[1.3] sm:text-[14px] text-white">{n.title}</span>
                  <span className="mt-[2px] block text-[11px] leading-[1.35] sm:mt-[3px] sm:text-[12px] text-white/50">{n.body}</span>
                  <span className="mt-[4px] block text-[10px] sm:mt-[5px] sm:text-[11px] leading-normal text-white/30">{n.time}</span>
                </span>
                {n.unread && (
                  <span className="mt-[6px] shrink-0">
                    <span aria-hidden className="block h-[6px] w-[6px] rounded-full bg-gold-accent shadow-[0_0_8px_rgba(153,128,74,0.9)]" />
                    <span className="sr-only">Unread</span>
                  </span>
                )}
              </Link>
            </li>
          ))}
          {items.length === 0 && <li className="border-t-[0.7px] border-white/[0.06] px-[16px] py-[24px] text-center text-[12px] text-white/50">You’re all caught up.</li>}
        </ul>
        {thumb && (
          <div aria-hidden className="pointer-events-none absolute bottom-[6px] right-[4px] top-[6px] w-[3px] rounded-full bg-white/[0.06]">
            <div
              className="absolute left-0 w-full rounded-full bg-white/40"
              style={{ top: `${thumb.top}%`, height: `${thumb.height}%` }}
            />
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
