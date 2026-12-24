/**
 * Affiliate dashboard constants (routes, assets, filters, copy). Live data comes from ./affiliateApi.
 * currentUser is only the fallback of the standalone UserMenu.
 */

export const DASH_ASSETS = "/images/affiliate-dashboard";
export const AFFILIATE_BASE = "/affiliates/dashboard";

export const AFFILIATE_PROFILE = `${AFFILIATE_BASE}/profile`;
export const AFFILIATE_REFERRALS = `${AFFILIATE_BASE}/referrals`;

export const REFERRAL_BASE = "https://perpeye.xyz/ref/";
/** Referral code rules: 3–20 letters, numbers, "-" or "_". */
export const REFERRAL_CODE_PATTERN = /^[A-Za-z0-9_-]{3,20}$/;

export const currentUser = {
  name: "Hafiz",
  email: "hafiz123@gmail.com",
  levelLabel: "Level 1 partner",
  // TODO(backend): real referral code/link from the affiliate API.
  referralCode: "hafiz",
  referralLink: `${REFERRAL_BASE}hafiz`,
  avatar: `${DASH_ASSETS}/avatars/hafiz.png`,
  /** Whether username/avatar show on the public leaderboard (Profile → Visibility). */
  leaderboardPublic: true,
};

/** Topbar heading per route; Overview greets the user. */
export const PAGE_HEADERS: Record<string, { title: string; subtitle: string }> = {
  [AFFILIATE_BASE]: {
    title: "Welcome back",
    subtitle: "Track referrals, commissions and perks in one place.",
  },
  [AFFILIATE_PROFILE]: {
    title: "My Profile",
    subtitle: "Manage your profile and personal information.",
  },
  [AFFILIATE_REFERRALS]: {
    title: "Referrals",
    subtitle: "Everyone who signed up with your link.",
  },
  [`${AFFILIATE_BASE}/commissions`]: {
    title: "Commissions",
    subtitle: "Your earnings by month and level.",
  },
  [`${AFFILIATE_BASE}/payouts`]: {
    title: "Payouts",
    subtitle: "Balance and payout history.",
  },
  [`${AFFILIATE_BASE}/giveaways`]: {
    title: "Giveaways",
    subtitle: "Perks unlocked by your level.",
  },
  [`${AFFILIATE_BASE}/certificates`]: {
    title: "Certificates",
    subtitle: "Download or share a certificate for every level you complete.",
  },
};

export type Notification = {
  id: string;
  /** Sidebar icon name (e.g. "referrals") or "leaderboard". */
  icon: "certificates" | "referrals" | "commissions" | "leaderboard" | "giveaways" | "payouts";
  title: string;
  body: string;
  time: string;
  href: string;
  unread: boolean;
};

export type StatCardData = {
  label: string;
  value: string;
  icon: string;
  iconSize: number;
  /** Green pill under the value (e.g. "+14 this month"). */
  delta?: string;
  /** Plain caption under the value when there is no pill. */
  caption?: string;
  sparkline?: string;
  /** Gold gradient "highlight" card (Pending Payout). */
  highlight?: boolean;
};

export const EARNING_RANGES = ["All", "7d", "30d", "90d"] as const;
export type EarningRange = (typeof EARNING_RANGES)[number];

export const REFERRAL_FILTERS = ["All", "Active", "Pending", "Inactive"] as const;
export type ReferralFilter = (typeof REFERRAL_FILTERS)[number];
export const REFERRALS_PAGE_SIZE = 6;

/* ---------- Payouts ---------- */

/** USDC on BNB Smart Chain (BEP-20) address: 0x + 40 hex chars. */
export const BSC_ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;

export const PAYOUT_FILTERS = ["All", "Paid", "Pending"] as const;
export type PayoutFilter = (typeof PAYOUT_FILTERS)[number];

export const formatUsd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });