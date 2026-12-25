"use client";

import { cn } from "@/lib/utils";
import type { ApiRisk } from "@/components/terminal/tradingApi";
import { num, money } from "./accountApi";

const LEVEL_TEXT: Record<string, string> = {
  CAUTION: "Caution: half of a loss allowance is used.",
  WARNING: "Warning: 75% of a loss allowance is used.",
  CRITICAL: "Critical: 90% of a loss allowance is used. One more losing move can breach the account.",
};

/** Account status banners from the risk engine: loss-allowance level, stale prices, exposure cap (none once breached). */
export function AccountNotices({ risk }: { risk: ApiRisk | null }) {
  if (!risk) return null;
  const breached = risk.status === "BREACHED" || risk.status === "DISABLED";
  const level = risk.usage.level && LEVEL_TEXT[risk.usage.level];

  return (
    <div className="flex flex-col gap-[10px] empty:hidden">
      {!breached && level && (
        <p role="status" className={cn("border-l-[1.5px] px-[16px] py-[10px] text-[13px]", risk.usage.level === "CRITICAL" ? "border-[#E14040] bg-[#E14040]/[0.12] text-[#E14040]" : "border-gold-accent bg-gold-accent/10 text-[#C9B27A]")}>
          {level}
        </p>
      )}
      {!breached && risk.feedHealthy === false && (
        <p role="status" className="border-l-[1.5px] border-gold-accent bg-gold-accent/10 px-[16px] py-[10px] text-[13px] text-[#C9B27A]">
          A price for one of your open positions is delayed. The account is not evaluated (no breach, no pass) until prices recover.
        </p>
      )}
      {!breached && risk.exposure?.overCap && (
        <p role="status" className="border-l-[1.5px] border-gold-accent bg-gold-accent/10 px-[16px] py-[10px] text-[13px] text-[#C9B27A]">
          Total exposure {money(num(risk.exposure.gross))} is above the {risk.exposure.multiple}× equity cap ({money(num(risk.exposure.limit))}). Only orders that reduce positions are accepted.
        </p>
      )}
    </div>
  );
}
