"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Public platform figures (GET /stats): computed by the backend from payouts, accounts and fills. */
export type PublicStats = {
  asOf: string;
  payoutReserveUsd: number;
  lifetimePayoutsUsd: number;
  payoutsCount: number;
  /** null until the first payout is paid */
  avgPayoutSeconds: number | null;
  fundedAumUsd: number;
  tradedVolumeUsd: number;
  activeTraders: number;
  recentPayouts: { wallet: string; amountUsd: number; at: string }[];
  maxTotalFundingUsd: number;
  profitSplitPct: number;
  payoutCooldownHours: number;
};

export function usePublicStats() {
  return useQuery({ queryKey: ["public-stats"], queryFn: () => api<PublicStats>("/stats"), staleTime: 60_000, refetchInterval: 60_000, retry: 1 });
}

/** A figure split for display / count-up: 1_730_000 -> { prefix "$", value 1.73, decimals 2, suffix "M" }. */
export type StatParts = { prefix: string; value: number; decimals: number; suffix: string };

export function moneyParts(usd: number): StatParts {
  const [div, suffix] = usd >= 1e9 ? [1e9, "B"] : usd >= 1e6 ? [1e6, "M"] : usd >= 1e3 ? [1e3, "K"] : [1, ""];
  const v = usd / div;
  return { prefix: "$", value: v, decimals: div === 1 ? 0 : v >= 100 ? 1 : 2, suffix };
}

/** 8.3 -> 8.3s, 540 -> 9.0m, 7200 -> 2.0h, 172800 -> 2.0d. */
export function durationParts(sec: number): StatParts {
  const [div, suffix] = sec >= 86_400 ? [86_400, "d"] : sec >= 3_600 ? [3_600, "h"] : sec >= 60 ? [60, "m"] : [1, "s"];
  return { prefix: "", value: sec / div, decimals: 1, suffix };
}

export const statText = (p: StatParts) => `${p.prefix}${p.value.toFixed(p.decimals)}${p.suffix}`;

/** The five hero figures; "—" where there is no data yet (e.g. average payout time before the first payout). */
export function heroStats(s: PublicStats | undefined) {
  return [
    { label: "Payout reserve", parts: s ? moneyParts(s.payoutReserveUsd) : null },
    { label: "Lifetime payouts", parts: s ? moneyParts(s.lifetimePayoutsUsd) : null },
    { label: "Avg payout time", parts: s && s.avgPayoutSeconds != null ? durationParts(s.avgPayoutSeconds) : null },
    { label: "Funded trader AUM", parts: s ? moneyParts(s.fundedAumUsd) : null },
    { label: "Traded volume", parts: s ? moneyParts(s.tradedVolumeUsd) : null },
  ];
}
