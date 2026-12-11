"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** GET /trading/leaderboard: traders ranked by net trading result (realized PnL - fees) over the last 15 days. */
export type LeaderRow = { rank: number; name: string; avatar: string | null; pnl: number; winRatePct: number | null; volume: number; trades: number };
export type Leaderboard = { period: { from: string; to: string; days: number }; rows: LeaderRow[]; you: LeaderRow | null };

export const useLeaderboard = () =>
  useQuery({ queryKey: ["trading", "leaderboard"], queryFn: () => api<Leaderboard>("/trading/leaderboard"), staleTime: 60_000, refetchInterval: 60_000, retry: false });
