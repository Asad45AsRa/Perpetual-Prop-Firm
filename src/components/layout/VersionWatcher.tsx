"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { writesSettled } from "@/lib/api";

// The build this tab is running (inlined at build time, see next.config.ts).
const RUNNING = process.env.NEXT_PUBLIC_BUILD_ID;
const CHECK_MS = Number(process.env.NEXT_PUBLIC_VERSION_CHECK_MS) || 60_000;
const REMIND_MS = Number(process.env.NEXT_PUBLIC_UPDATE_REMIND_MS) || 30 * 60_000;
const MAX_BACKOFF_MS = 10 * 60_000;
// "Later" is shared by all tabs (localStorage + storage event), so one dismissal quiets every open tab.
const LATER_KEY = "perpeye.update.later";

type Latest = { buildId: string; mandatory: boolean };

const laterFor = (buildId: string) => {
  try {
    const v = JSON.parse(localStorage.getItem(LATER_KEY) ?? "null") as { buildId: string; until: number } | null;
    return v?.buildId === buildId && Date.now() < v.until;
  } catch {
    return false;
  }
};

/**
 * "A new version is available" notice. Checks /version.json every minute and when the tab regains focus; shows the
 * notice only when the deployed build differs from this tab's build. A failed check never counts as an update.
 * Update Now waits for any order request still in flight, then reloads; positions, orders and TP / SL live on the server.
 */
export function VersionWatcher() {
  const [latest, setLatest] = useState<Latest | null>(null);
  const [, rerender] = useState(0);
  const [updating, setUpdating] = useState(false);

  const check = useCallback(async () => {
    const res = await fetch("/version.json", { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const v = (await res.json()) as { buildId?: string | null; mandatory?: boolean };
    setLatest(v.buildId && RUNNING && v.buildId !== RUNNING ? { buildId: v.buildId, mandatory: !!v.mandatory } : null);
  }, []);

  useEffect(() => {
    if (!RUNNING) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = CHECK_MS;
    let stopped = false;
    const run = async () => {
      try {
        await check();
        delay = CHECK_MS;
      } catch {
        delay = Math.min(delay * 2, MAX_BACKOFF_MS); // offline / server busy: back off quietly
      }
      if (!stopped) timer = setTimeout(run, delay);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      void run();
    };
    const onStorage = (e: StorageEvent) => e.key === LATER_KEY && rerender((n) => n + 1);
    timer = setTimeout(run, 5_000); // first check shortly after load
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("storage", onStorage);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("storage", onStorage);
    };
  }, [check]);

  if (!latest || (!latest.mandatory && laterFor(latest.buildId))) return null;

  const later = () => {
    localStorage.setItem(LATER_KEY, JSON.stringify({ buildId: latest.buildId, until: Date.now() + REMIND_MS }));
    rerender((n) => n + 1);
  };
  const updateNow = async () => {
    setUpdating(true);
    // An order request cut off mid-flight could lose its acknowledgement: wait for it (orders carry idempotency keys anyway)
    await writesSettled(15_000);
    window.location.reload();
  };

  return (
    <div
      role={latest.mandatory ? "alertdialog" : "status"}
      aria-live="polite"
      aria-labelledby="version-update-title"
      className="fixed bottom-[20px] right-[20px] z-[100] w-[min(360px,calc(100vw-40px))] border border-gold-accent/30 bg-[#16140f] p-[16px] text-white shadow-[0_10px_40px_rgba(0,0,0,0.6)]"
    >
      <p id="version-update-title" className="text-[14px] font-medium">
        {latest.mandatory ? "Update Required" : "A New Version Is Available"}
      </p>
      <p className="mt-[6px] text-[12px] leading-[17px] text-white/60">
        {latest.mandatory
          ? "This release must be loaded to keep trading safely. Your positions, orders and TP / SL stay on the server and are not affected."
          : "Update your trading terminal to access the latest improvements."}
      </p>
      <div className="mt-[14px] flex justify-end gap-[8px]">
        {!latest.mandatory && (
          <button type="button" onClick={later} disabled={updating} className="h-[32px] border border-white/10 px-[14px] text-[12px] text-white/70 hover:border-white/25 hover:text-white disabled:opacity-50">
            Later
          </button>
        )}
        {/* Site gold-gradient button (same as GoldButton), with a refresh glyph that spins while updating */}
        <button
          type="button"
          onClick={updateNow}
          disabled={updating}
          className="inline-flex h-[32px] items-center gap-[6px] bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] px-[14px] text-[12px] font-medium text-ink shadow-[0_4px_14px_rgba(153,128,74,0.35)] transition-[opacity,transform] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98] disabled:opacity-70"
        >
          <RefreshCw aria-hidden className={updating ? "h-[13px] w-[13px] animate-spin" : "h-[13px] w-[13px]"} />
          {updating ? "Finishing order requests…" : "Update Now"}
        </button>
      </div>
    </div>
  );
}
