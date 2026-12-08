"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { errorText, requestBreachReview, useBreachReview, type ApiRisk } from "@/components/terminal/tradingApi";
import { num, money } from "./accountApi";

const LEVEL_TEXT: Record<string, string> = {
  CAUTION: "Caution: half of a loss allowance is used.",
  WARNING: "Warning: 75% of a loss allowance is used.",
  CRITICAL: "Critical: 90% of a loss allowance is used. One more losing move can breach the account.",
};

const BREACH_TEXT: Record<string, string> = { DAILY_LOSS_BREACH: "Daily loss limit", MAX_DRAWDOWN_BREACH: "Max drawdown limit" };

const utc = (iso: string) => iso.slice(0, 16).replace("T", " ");

/** Technical breach review (72 hours after a breach). The decision is recorded by the risk team, a legitimate breach is never reversed. */
function BreachReview({ accountId, risk }: { accountId: string; risk: ApiRisk }) {
  const qc = useQueryClient();
  const review = useBreachReview(accountId, true);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await requestBreachReview(accountId, reason.trim());
      await qc.invalidateQueries({ queryKey: ["trading", "breach-review", accountId] });
      await qc.invalidateQueries({ queryKey: ["trading", "risk", accountId] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const state = review.data;
  const deadline = state?.deadlineAt ?? risk.breach?.reviewDeadline ?? null;
  const open = deadline ? Date.now() <= new Date(deadline).getTime() : false;

  if (state?.review) {
    return (
      <p className="mt-[8px] text-[12px] leading-[1.4] text-white/70">
        Review {state.review.status === "OPEN" ? "requested, waiting for the risk team" : state.review.status === "APPROVED" ? "approved" : "rejected"} ({utc(state.review.requestedAt)} UTC).
        {state.review.resolutionNote ? ` Note: ${state.review.resolutionNote}` : ""}
        {state.review.status === "APPROVED" ? " An approved review does not reinstate the account by itself: the account status above is the final word." : ""}
      </p>
    );
  }
  if (!open) return <p className="mt-[8px] text-[12px] text-white/50">The 72 hour review window has ended. Contact support for an exception.</p>;

  return (
    <div className="mt-[10px]">
      <p className="text-[12px] leading-[1.4] text-white/70">
        If a data error, outage, duplicate fill or software fault caused this, request a technical review{deadline ? ` before ${utc(deadline)} UTC` : ""}. A review does not reverse a legitimate loss-limit breach.
      </p>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={2000}
        rows={3}
        placeholder="What went wrong? (at least 10 characters)"
        className="mt-[8px] w-full resize-none border border-white/[0.13] bg-black/30 px-[10px] py-[8px] text-[13px] text-white outline-none placeholder:text-white/30"
      />
      <div className="mt-[8px] flex items-center gap-[12px]">
        <button
          type="button"
          disabled={busy || reason.trim().length < 10}
          onClick={() => void submit()}
          className="h-[34px] bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] px-[14px] text-[13px] text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Sending…" : "Request review"}
        </button>
        {error && <span role="alert" className="text-[12px] text-[#FF8A8A]">{error}</span>}
      </div>
    </div>
  );
}

/** Account status banners from the risk engine: breach, loss-allowance level, stale prices, exposure cap. */
export function AccountNotices({ accountId, risk }: { accountId: string; risk: ApiRisk | null }) {
  if (!risk) return null;
  const breached = risk.status === "BREACHED" || risk.status === "DISABLED";
  const level = risk.usage.level && LEVEL_TEXT[risk.usage.level];

  return (
    <div className="flex flex-col gap-[10px] empty:hidden">
      {breached && (
        <section role="alert" className="border-l-[1.5px] border-[#C71919] bg-[#C71919]/[0.12] px-[16px] py-[13px]">
          <p className="text-[14px] text-[#FF8A8A]">
            {risk.status === "DISABLED" ? "Account disabled" : "Account breached"}
            {risk.breach ? `: ${BREACH_TEXT[risk.breach.type] ?? risk.breach.type} reached (${utc(risk.breach.at)} UTC).` : "."}
          </p>
          {risk.statusReason && <p className="mt-[4px] text-[12px] text-white/70">{risk.statusReason}</p>}
          {risk.breach && <BreachReview accountId={accountId} risk={risk} />}
        </section>
      )}
      {!breached && level && (
        <p role="status" className={cn("border-l-[1.5px] px-[16px] py-[10px] text-[13px]", risk.usage.level === "CRITICAL" ? "border-[#C71919] bg-[#C71919]/[0.12] text-[#FF8A8A]" : "border-gold-accent bg-gold-accent/10 text-[#C9B27A]")}>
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
