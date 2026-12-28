"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";

/*
 * Real trader data from the backend (session cookies from the sign-in flow):
 *   GET /auth/me                          signed-in user + profile
 *   GET /trading/accounts                 my trading accounts (created by a paid challenge checkout)
 *   GET /trading/accounts/:id/risk        drawdown usage + profit-target progress per account
 *   GET /payouts                          my payouts
 */

export type MeUser = {
  id: string;
  email: string;
  username: string | null;
  avatar: string | null;
  leaderboardPublic: boolean;
  portals: string[];
  createdAt: string;
};

export type TradingAccount = {
  id: string;
  stage: "CHALLENGE" | "FUNDED";
  status: "ACTIVE" | "PASSED" | "BREACHED" | "DISABLED" | "PASS_CANDIDATE" | "CLOSURE_PENDING";
  startingBalance: string;
  balance: string;
  plan: { name: string; productKey?: string | null };
  createdAt: string;
  sourceAccountId?: string | null;
  /** A payout of this account is requested and not paid yet (trading is paused on all accounts meanwhile) */
  payoutPhase?: boolean;
  /** Set when this funded account passed its challenge on the same account */
  challengeHistory?: { passedAt: string; finalBalance: string } | null;
};

/** Free demo account (plan productKey DEMO): virtual balance, never funded, no payouts. */
export const isDemoAccount = (a: { plan?: { productKey?: string | null } | null }) => a.plan?.productKey === "DEMO";

export type AccountRisk = {
  equity: string;
  dailyLoss: { dayStartBalance: string; ratePct?: string };
  staticDrawdown?: { ratePct?: string };
  usage: { dailyUsedPct: string; staticUsedPct: string };
  profitTarget: { enabled: boolean; progressPct: string; ratePct?: string };
};

type Payout = { amount: string; status: "REQUESTED" | "APPROVED" | "REJECTED" | "SENT" | "CONFIRMED" | "FAILED" };

export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ user: MeUser; needsProfile: boolean }>("/auth/me"),
    retry: false,
    staleTime: 60_000,
  });

export const useAccounts = () =>
  useQuery({ queryKey: ["trading", "accounts"], queryFn: () => api<TradingAccount[]>("/trading/accounts"), staleTime: 30_000 });

export const useAccountRisk = (id: string) =>
  useQuery({ queryKey: ["trading", "risk", id], queryFn: () => api<AccountRisk>(`/trading/accounts/${id}/risk`), refetchInterval: 60_000 });

/** Sum of confirmed payouts (what "Lifetime Payouts" means). */
export const useLifetimePayouts = () =>
  useQuery({
    queryKey: ["payouts"],
    queryFn: () => api<Payout[]>("/payouts"),
    select: (rows) => rows.filter((p) => p.status === "CONFIRMED").reduce((s, p) => s + Number(p.amount), 0),
    staleTime: 60_000,
  });

/** Until the user picks one (same set as the sign-up avatar step). */
export const DEFAULT_AVATAR = "/images/affiliate-join/avatars/avatar-01.png";

/** Signed out (or session expired) on a dashboard page: send to sign-in. */
export function useRequireSignIn() {
  const router = useRouter();
  const { error } = useMe();
  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) router.replace("/login");
  }, [error, router]);
}

/** Returns a sign-out: calls `endpoint` (/auth/logout or /auth/logout-all), drops cached data, goes to /login. */
export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return async (endpoint: "/auth/logout" | "/auth/logout-all" = "/auth/logout") => {
    await api(endpoint, { method: "POST" }).catch(() => { });
    queryClient.clear();
    router.replace("/login");
  };
}

/** Display name: username, or the part of the email before @ until onboarding sets one. */
export const displayName = (u?: MeUser) => u?.username ?? u?.email.split("@")[0] ?? "";

/** Accounts a trader can still trade (the rest show under "Inactive"). */
export const isActiveAccount = (a: TradingAccount) => a.status === "ACTIVE" || a.status === "PASS_CANDIDATE";

/** Dashboard account groups (Cumulative PnL / Lifetime stats pickers). Demo accounts never count. */
export type AccountGroup = "all" | "challenge" | "funded";
export const GROUP_OPTIONS: { value: AccountGroup; label: string }[] = [
  { value: "all", label: "All" },
  { value: "challenge", label: "Challenge Phase" },
  { value: "funded", label: "Funded Stage" },
];
export function accountsInGroup(accounts: TradingAccount[], group: string) {
  const real = accounts.filter((a) => !isDemoAccount(a));
  if (group === "challenge") return real.filter((a) => a.stage === "CHALLENGE");
  if (group === "funded") return real.filter((a) => a.stage === "FUNDED");
  return real;
}