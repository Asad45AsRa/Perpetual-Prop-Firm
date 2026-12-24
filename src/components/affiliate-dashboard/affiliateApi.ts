"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatUsd } from "./data";

/*
 * Real affiliate data from the backend (/api/v1/affiliates, AFFILIATE portal session).
 * Money comes as strings with two decimals ("930.00"), percentages as numbers (15), dates as ISO strings.
 */

export type LevelName = "AXIS" | "ONYX" | "APEX";
export type RangeKey = "all" | "7d" | "30d" | "90d";

export type AffReferral = { id: string; user: string; avatar: string | null; date: string; status: "Active" | "Pending" | "Inactive"; commission: string };

export type Overview = {
  profile: { username: string | null; avatar: string | null; referralCode: string; referralLink: string; status: string; level: LevelName; levelNumber: number };
  stats: {
    totalReferrals: number;
    referralsThisMonth: number;
    totalCommissions: string;
    commissionsThisMonth: string;
    pendingPayout: string;
    inHold: string;
    clicks: number;
    signups: number;
    conversionRate: number;
  };
  levelProgress: {
    level: LevelName;
    referrals: number;
    nextLevel: LevelName | null;
    nextLevelAt: number | null;
    progress: number;
    milestones: { level: LevelName; levelNumber: number; minReferrals: number; reached: boolean }[];
  };
  recentReferrals: AffReferral[];
};

export type Earnings = {
  range: RangeKey;
  summary: { totalReferrals: number; referralsInRange: number; total: string; dailyAverage: string; bestDay: { date: string; amount: string } | null; vsPrevious: number | null };
  series: { date: string; earnings: string; recurring: string; signups: number }[];
};

export type BoardEntry = { rank: number | null; name: string; avatar: string | null; earning: string; isYou: boolean };
export type Leaderboard = {
  period: { key: RangeKey; label: string };
  podium: (BoardEntry & { place: number })[];
  rows: BoardEntry[];
  total: number;
  page: number;
  pageSize: number;
  you: BoardEntry;
};

export type ReferralPage = { items: AffReferral[]; total: number; page: number; pageSize: number; counts: { all: number; active: number; pending: number; inactive: number } };
export type ReferralLink = { code: string; link: string; clicks: number; signups: number; conversionRate: number };

export type CommissionSummary = {
  level: LevelName;
  levelNumber: number;
  commissionPct: number;
  recurringPct: number;
  holdDays: number;
  thisMonth: string;
  allTime: string;
  available: string;
  inHold: string;
  currentLevel: { level: LevelName; levelNumber: number; range: string; referrals: number; progress: number; terms: string };
  levels: { level: LevelName; levelNumber: number; minReferrals: number; maxReferrals: number | null; range: string; commissionPct: number; recurringPct: number; current: boolean }[];
};

export type PayoutSummary = {
  available: string;
  minimum: string;
  pendingApproval: string;
  inHold: string;
  paidToDate: string;
  wallet: string | null;
  walletShort: string | null;
  withdrawalsBlockedUntil: string | null;
  canWithdraw: boolean;
  blockedReason: "ACCOUNT_SUSPENDED" | "PAYOUTS_PAUSED" | "NO_WALLET" | "WALLET_COOLDOWN" | "BELOW_MINIMUM" | null;
};
export type AffPayout = { id: string; date: string; method: string; status: "Pending" | "Paid" | "Rejected"; amount: string; explorerUrl: string | null; rejectReason: string | null };
export type PayoutPage = { items: AffPayout[]; total: number; page: number; pageSize: number };

export type GiveawayRequest = { id: string; status: string; submittedAt: string };
export type Giveaways = { level: LevelName; tiers: { tier: LevelName; level: number; range: string; perks: string[]; unlocked: boolean; request: GiveawayRequest | null }[] };

export type Certificate = { level: number; tier: LevelName; range: string; unlockAt: number; unlocked: boolean; issuedAt: string | null; certificateId: string | null };
export type Certificates = { referrals: number; recipient: string; items: Certificate[] };

const opts = { staleTime: 30_000, retry: false } as const;

export const useOverview = () => useQuery({ queryKey: ["affiliate", "overview"], queryFn: () => api<Overview>("/affiliates/overview"), ...opts });

export const useEarnings = (range: RangeKey) =>
  useQuery({ queryKey: ["affiliate", "earnings", range], queryFn: () => api<Earnings>(`/affiliates/earnings?range=${range}`), placeholderData: keepPreviousData, ...opts });

export const useLeaderboard = (page: number, pageSize: number) =>
  useQuery({
    queryKey: ["affiliate", "leaderboard", page, pageSize],
    queryFn: () => api<Leaderboard>(`/affiliates/leaderboard?page=${page}&pageSize=${pageSize}`),
    placeholderData: keepPreviousData,
    ...opts,
  });

export const useReferrals = (status: string, page: number, pageSize: number) =>
  useQuery({
    queryKey: ["affiliate", "referrals", status, page, pageSize],
    queryFn: () => api<ReferralPage>(`/affiliates/referrals?status=${status}&page=${page}&pageSize=${pageSize}`),
    placeholderData: keepPreviousData,
    ...opts,
  });

// `enabled` = false skips the request (a trader without the affiliate portal would only get a 403)
export const useReferralLink = (enabled = true) =>
  useQuery({ queryKey: ["affiliate", "referral-link"], queryFn: () => api<ReferralLink>("/affiliates/referral-link"), enabled, ...opts });

export const useCommissionSummary = () =>
  useQuery({ queryKey: ["affiliate", "commissions", "summary"], queryFn: () => api<CommissionSummary>("/affiliates/commissions/summary"), ...opts });

export const usePayoutSummary = () => useQuery({ queryKey: ["affiliate", "payouts", "summary"], queryFn: () => api<PayoutSummary>("/affiliates/payouts/summary"), ...opts });

export const usePayouts = (status: string, page: number, pageSize: number) =>
  useQuery({
    queryKey: ["affiliate", "payouts", "list", status, page, pageSize],
    queryFn: () => api<PayoutPage>(`/affiliates/payouts?status=${status}&page=${page}&pageSize=${pageSize}`),
    placeholderData: keepPreviousData,
    ...opts,
  });

export const useGiveaways = () => useQuery({ queryKey: ["affiliate", "giveaways"], queryFn: () => api<Giveaways>("/affiliates/giveaways"), ...opts });

export const useCertificates = () => useQuery({ queryKey: ["affiliate", "certificates"], queryFn: () => api<Certificates>("/affiliates/certificates"), ...opts });

/** "930.00" -> "$930.00" */
export const usd = (amount: string) => formatUsd(Number(amount));

/** ISO date or "2026-12-09" -> "Dec 9" (UTC, so a day key never shifts). */
export const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export const LEVEL_ART: Record<LevelName, { image: string; w: number; h: number }> = {
  AXIS: { image: "/images/affiliate-dashboard/level-axis.png", w: 27, h: 25 },
  ONYX: { image: "/images/affiliate-dashboard/level-onyx.png", w: 17, h: 30 },
  APEX: { image: "/images/affiliate-dashboard/level-apex.png", w: 22, h: 30 },
};