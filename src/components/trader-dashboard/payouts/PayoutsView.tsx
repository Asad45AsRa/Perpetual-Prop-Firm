"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Dropdown } from "@/components/ui/Dropdown";
import { durationParts, moneyParts, statText, usePublicStats } from "@/lib/publicStats";
import { NumberedPager, StatusChip, tabChip } from "@/components/affiliate-dashboard/Panel";
import { accountNo, errorText } from "@/components/terminal/tradingApi";
import { useTabState } from "@/components/terminal/TradingPrefs";
import { LifetimeStats } from "../LifetimeStats";
import { useAccounts, type TradingAccount } from "../traderApi";
import { Card } from "../account/ui";
import { PAYOUT_FILTERS, type TraderPayout, type TraderPayoutFilter } from "./data";
import { PayoutCertificateDialog, type PayoutCert } from "./PayoutCertificate";

/*
 * Live Payouts page:
 *   GET  /stats                               payout reserve, total payouts issued, average payout time (platform)
 *   GET  /trading/accounts                    the trader's accounts (funded + ACTIVE can request a payout)
 *   GET  /payouts/eligibility/:accountId      available trader share, minimum, networks, split, cooldown
 *   POST /payouts                             request (the backend checks every payout rule and reserves the gross once)
 *   GET  /payouts                             the trader's payout history
 */

type Eligibility = { eligible: boolean; available: string; minPayout: string; networks: string[]; profitSplitPct: string; cooldownHours: number };
type ApiPayout = {
  id: string;
  accountId: string;
  amount: string;
  grossAmount: string | null;
  splitPct: string | null;
  asset: string;
  network: string;
  status: "REQUESTED" | "APPROVED" | "REJECTED" | "SENT" | "CONFIRMED" | "FAILED";
  rejectReason: string | null;
  createdAt: string;
  updatedAt: string;
  txHash: string | null;
};

const NETWORK_LABEL: Record<string, string> = {
  ARBITRUM: "USDC · Arbitrum One",
  BEP20: "USDT · BNB Smart Chain (BEP-20)",
  ERC20: "USDT · Ethereum (ERC-20)",
  TRC20: "USDT · Tron (TRC-20)",
};
// Arbitrum payouts are native USDC (checked on-chain); the older networks pay USDT
const assetOf = (network: string) => (network === "ARBITRUM" ? "USDC" : "USDT");
const addressOk = (network: string, a: string) => (network === "TRC20" ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a) : /^0x[0-9a-fA-F]{40}$/.test(a));
const accountName = (a: TradingAccount) => `Account #${accountNo(a)}`;
const compactSize = (v: number) => (v >= 1e6 ? `$${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${+(v / 1e3).toFixed(1)}K` : `$${v}`);

/** Figma gold-gradient icons, kept at their exported sizes. */
const OVERVIEW_ICONS = {
  reserve: { src: "/images/trader-dashboard/payout-reserve.svg", size: 18 },
  issued: { src: "/images/trader-dashboard/payouts-issued.svg", size: 20 },
  time: { src: "/images/trader-dashboard/payout-time.svg", size: 22 },
} as const;
const PAGE_SIZE = 5;
const money0 = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const money2 = (n: number) => `$${(Math.floor(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Figma stat card: gold-tinted gradient, label, big value, muted note, icon tile top-right. */
function OverviewCard({ label, value, note, icon }: { label: string; value: string; note: string; icon: keyof typeof OVERVIEW_ICONS }) {
  const ico = OVERVIEW_ICONS[icon];
  return (
    <article className="relative min-h-[150px] border-[0.7px] border-white/[0.13] bg-[linear-gradient(180deg,rgba(255,255,255,0.1),rgba(153,128,74,0.1))] px-[15px] pb-[16px] pt-[19px] backdrop-blur-[10px]">
      <p className="text-[12px] leading-[1.3] text-white/50">{label}</p>
      <p className="mt-[8px] text-[32px] leading-[1.3] tracking-[-0.7px] text-white sm:text-[35px]">{value}</p>
      <p className="mt-[22px] text-[12px] leading-normal text-white/50">{note}</p>
      <span className="absolute right-[17px] top-[19px] flex h-[34px] w-[34px] items-center justify-center border-[0.57px] border-white/[0.06] bg-white/[0.06]">
        <Image src={ico.src} alt="" width={ico.size} height={ico.size} unoptimized style={{ width: ico.size, height: ico.size }} />
      </span>
    </article>
  );
}

function BalanceCard({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <Card title={label} action={<Image src="/images/trader-dashboard/profit-coin.svg" alt="" width={35} height={35} unoptimized className="h-[35px] w-[35px]" />} bodyClassName="px-[16px] pb-[16px]">
      <p className="text-[36px] leading-[1.15] tracking-[-0.7px] text-white">{money0(value)}</p>
      <span className="mt-[18px] inline-flex h-[30px] items-center border-l-[1.5px] border-gold-accent bg-gold-accent/15 px-[11px] text-[12px] text-[#C9B27A]">{note}</span>
    </Card>
  );
}

const field = "flex min-h-[34px] items-center border-[0.57px] border-white/[0.06] bg-white/[0.06] px-[12px] text-[13px] text-white";

function RequestPayout({ funded, eligibility, onDone }: { funded: TradingAccount[]; eligibility: Record<string, Eligibility | undefined>; onDone: () => void }) {
  // Shared with the terminal and account page; a non-funded pick falls back to the first funded account
  const [account, setAccount] = useTabState<string>("account", "");
  const [network, setNetwork] = useState("");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const acct = funded.find((a) => a.id === account) ?? funded[0];
  const info = acct ? eligibility[acct.id] : undefined;
  const available = Number(info?.available ?? 0);
  const min = Number(info?.minPayout ?? 0);
  const networks = info?.networks ?? [];
  const net = networks.includes(network) ? network : (networks[0] ?? "");

  const step = (delta: number) => {
    const current = Number(amount.replace(/[$,]/g, "")) || 0;
    setAmount(String(Math.min(Math.floor(available), Math.max(0, Math.round(current + delta)))));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!acct) return;
    const n = Number(amount.replace(/[$,]/g, ""));
    if (!addressOk(net, address.trim())) return setError(net === "TRC20" ? "Enter a valid Tron address (T followed by 33 characters)." : "Enter a valid address (0x followed by 40 characters).");
    if (!Number.isFinite(n) || n <= 0) return setError("Enter an amount greater than $0.");
    if (n < min) return setError(`The minimum payout is ${money0(min)}.`);
    if (n > available) return setError(`You can request up to ${money2(available)}.`);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await api("/payouts", { method: "POST", body: { accountId: acct.id, amount: String(n), asset: assetOf(net), network: net, walletAddress: address.trim() } });
      setNotice(`Payout of ${money0(n)} requested. It's now pending review.`);
      setAmount("");
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Request Payout" className="h-full" bodyClassName="px-[16px] pb-[16px]">
      {funded.length === 0 ? (
        <p className="py-[30px] text-center text-[13px] text-white/50">Payouts open once you have an active funded account. Pass a challenge or start an Instant account.</p>
      ) : (
      <form noValidate onSubmit={(e) => void submit(e)} className="grid grid-cols-[80px_1fr] items-center gap-x-[12px] gap-y-[10px] text-[12px]">
        <label htmlFor="payout-account" className="text-white/50">Account</label>
        <Dropdown
          id="payout-account"
          label="Account"
          value={acct?.id ?? ""}
          onChange={setAccount}
          options={funded.map((a) => ({ value: a.id, label: `${accountName(a)} · $${Number(a.startingBalance).toLocaleString("en-US", { maximumFractionDigits: 2 })} · ${a.plan.name}` }))}
          className="min-h-[34px] w-full"
          buttonClassName={cn(field, "w-full pr-[12px] hover:border-gold-accent/50")}
          chevronClassName="h-[14px] w-[14px]"
        />

        <span className="text-white/50">Available</span>
        <span className="flex flex-wrap items-center gap-[10px]">
          <span className="w-fit bg-[#1CB75A]/[0.12] px-[10px] py-[7px] text-[13px] text-[#1CB75A]">{info ? money2(available) : "…"}</span>
          {info && <span className="text-[11px] text-white/40">Minimum {money0(min)} · your share {info.profitSplitPct}% · one payout per {info.cooldownHours}h</span>}
        </span>

        <label htmlFor="payout-network" className="text-white/50">Network</label>
        <Dropdown
          id="payout-network"
          label="Network"
          value={net}
          onChange={setNetwork}
          options={networks.map((n) => ({ value: n, label: NETWORK_LABEL[n] ?? n }))}
          className="min-h-[34px] w-full"
          buttonClassName={cn(field, "w-full pr-[12px] hover:border-gold-accent/50")}
          chevronClassName="h-[14px] w-[14px]"
        />

        <label htmlFor="payout-address" className="text-white/50">Address</label>
        <input
          id="payout-address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder={net === "TRC20" ? "T…" : "0x…"}
          spellCheck={false}
          autoComplete="off"
          className={cn(field, "w-full min-w-0 text-[#C9B27A] outline-none placeholder:text-white/30 focus:border-gold-accent")}
        />

        <label htmlFor="payout-amount" className="text-white/50">Amount</label>
        <span className={cn(field, "gap-[8px] pr-[8px] focus-within:border-gold-accent")}>
          <span className="text-white/60">$</span>
          <input
            id="payout-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            aria-invalid={!!error}
            aria-describedby={error ? "payout-error" : undefined}
            className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-white/30"
          />
          <button type="button" onClick={() => setAmount(String(Math.floor(available * 100) / 100))} className="px-[6px] text-[11px] text-white/60 hover:text-white">
            MAX
          </button>
          {/* Figma stepper: ±$100, clamped to 0…available */}
          <span className="flex flex-col">
            <button type="button" aria-label="Increase amount by $100" onClick={() => step(100)} className="flex h-[11px] w-[16px] items-center justify-center text-white/60 hover:text-white">
              <ChevronUp aria-hidden className="h-[12px] w-[12px]" strokeWidth={2.5} />
            </button>
            <button type="button" aria-label="Decrease amount by $100" onClick={() => step(-100)} className="flex h-[11px] w-[16px] items-center justify-center text-white/60 hover:text-white">
              <ChevronDown aria-hidden className="h-[12px] w-[12px]" strokeWidth={2.5} />
            </button>
          </span>
        </span>

        <div className="col-span-2 mt-[6px]">
          {/* Backend: a request closes every open position at market, cancels working orders and pauses trading on all accounts until paid */}
          <p className="mb-[10px] border-l-[1.5px] border-gold-accent bg-gold-accent/10 px-[10px] py-[8px] text-[11px] leading-[1.45] text-[#C9B27A]">
            Requesting a payout closes all open positions on all your accounts at market and cancels open orders. Trading stays paused on every account until the payout is paid; the account then restarts at its starting balance.
          </p>
          {error && (
            <p id="payout-error" role="alert" className="mb-[8px] text-[11px] text-[#E14040]">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={!acct || !info?.eligible || available <= 0 || busy}
            className="flex h-[41px] w-full items-center justify-center bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] text-[14px] text-ink transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Requesting…" : "Request Payout"}
          </button>
          <p role="status" className="mt-[8px] min-h-[15px] text-[11px] text-[#1CB75A]">
            {notice}
          </p>
        </div>
      </form>
      )}
    </Card>
  );
}

const COLS = "grid grid-cols-[70px_minmax(200px,1.6fr)_90px_80px_90px_90px_150px] items-center gap-x-[12px] px-[16px]";

function History({ rows }: { rows: TraderPayout[] }) {
  const [filter, setFilter] = useState<TraderPayoutFilter>("All");
  const [page, setPage] = useState(0);
  const filtered = filter === "All" ? rows : rows.filter((r) => r.status === filter);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const [cert, setCert] = useState<PayoutCert | null>(null);

  return (
    <Card
      title="Payout History"
      subtitle="View your previous payouts and pending payments."
      action={
        <div role="tablist" aria-label="Payout status" className="flex gap-[9px]">
          {PAYOUT_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => {
                setFilter(f);
                setPage(0);
              }}
              className={tabChip(filter === f)}
            >
              {f}
            </button>
          ))}
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[890px] border-separate border-spacing-0 text-left">
          <caption className="sr-only">Payout history</caption>
          <thead>
            <tr className={cn(COLS, "h-[47px] bg-white/[0.04] text-[12px] text-white/50")}>
              <th className="font-normal">Date</th>
              <th className="font-normal">Plan</th>
              <th className="font-normal">Amount</th>
              <th className="font-normal">Profit Split</th>
              <th className="font-normal">After Split</th>
              <th className="font-normal">Payment Method</th>
              <th className="text-right font-normal">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className={cn(COLS, "h-[52px] border-t-[0.7px] border-white/[0.06] text-[13px] text-white/60")}>
                <td>{r.date}</td>
                <td>{r.plan}</td>
                <td>{money0(r.amount)}</td>
                <td>{r.split}%</td>
                <td className="text-[#1CB75A]">{money0(r.afterSplit ?? (r.amount * r.split) / 100)}</td>
                <td>{r.method}</td>
                <td className="flex items-center justify-end gap-[8px]">
                  <StatusChip tone={r.status === "Pending" ? "amber" : r.status === "Paid" ? "green" : "muted"} className="h-[22px] text-[12px] leading-normal">
                    {r.status}
                  </StatusChip>
                  {r.cert && (
                    <button type="button" onClick={() => setCert(r.cert!)} aria-label={`Payout certificate of ${r.date}`} title="Payout certificate" className="flex h-[22px] items-center px-[6px] text-[11px] text-gold-accent hover:text-white">
                      Certificate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="border-t-[0.7px] border-white/[0.06] py-10 text-center text-[13px] text-white/50">{filter === "All" ? "No payouts yet." : `No ${filter.toLowerCase()} payouts.`}</p>}
      </div>

      <NumberedPager page={current} pages={pages} shown={shown.length} total={filtered.length} onPage={setPage} label="Payout pages" />
      <PayoutCertificateDialog cert={cert} onClose={() => setCert(null)} />
    </Card>
  );
}

/** Trader "Payouts" (Figma 1603:394): reserve stats, lifetime stats, balances, payout request form, payout history. */
export function PayoutsView() {
  const queryClient = useQueryClient();
  const stats = usePublicStats().data;
  const accounts = useAccounts().data ?? [];
  const funded = accounts.filter((a) => a.stage === "FUNDED" && a.status === "ACTIVE");
  const elig = useQueries({
    queries: funded.map((a) => ({ queryKey: ["payouts", "eligibility", a.id], queryFn: () => api<Eligibility>(`/payouts/eligibility/${a.id}`), staleTime: 15_000 })),
  });
  const eligibility = Object.fromEntries(funded.map((a, i) => [a.id, elig[i].data])) as Record<string, Eligibility | undefined>;
  const payoutsQ = useQueries({ queries: [{ queryKey: ["payouts", "mine"], queryFn: () => api<ApiPayout[]>("/payouts"), staleTime: 15_000 }] })[0];

  // Withdrawable = the trader share still available on every funded account; profit = balance above the starting balance
  const withdrawable = funded.reduce((s, a) => s + Number(eligibility[a.id]?.available ?? 0), 0);
  const subProfit = funded.reduce((s, a) => s + Math.max(0, Number(a.balance) - Number(a.startingBalance)), 0);

  const byId = new Map(accounts.map((a) => [a.id, a]));
  const history: TraderPayout[] = (payoutsQ.data ?? []).map((p) => {
    const a = byId.get(p.accountId);
    const split = Number(p.splitPct ?? eligibility[p.accountId]?.profitSplitPct ?? 80);
    const afterSplit = Number(p.amount);
    return {
      id: p.id,
      date: new Date(p.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      plan: a ? `${accountName(a)} · ${compactSize(Number(a.startingBalance))} · ${a.plan.name}` : `Account #PE-${p.accountId.slice(-4).toUpperCase()}`,
      // Gross distribution and the trader share after the split
      amount: Number(p.grossAmount ?? afterSplit / (split / 100)),
      split,
      afterSplit,
      method: `${p.asset} · ${p.network}`,
      status: p.status === "CONFIRMED" ? "Paid" : p.status === "REJECTED" ? "Rejected" : p.status === "FAILED" ? "Failed" : "Pending",
      // Paid payouts get a certificate: the trader share, the account and the on-chain transaction
      cert:
        p.status === "CONFIRMED"
          ? { id: p.id, amount: afterSplit, accountLabel: a ? `${accountName(a)} · ${compactSize(Number(a.startingBalance))} account` : `Account #PE-${p.accountId.slice(-4).toUpperCase()}`, issued: p.updatedAt, txHash: p.txHash, network: p.network }
          : undefined,
    };
  });

  const overview = [
    { label: "Payout Reserve", value: stats ? statText(moneyParts(stats.payoutReserveUsd)) : "—", note: "Treasury set aside for trader payouts", icon: "reserve" as const },
    { label: "Total Payouts Issued", value: stats ? statText(moneyParts(stats.lifetimePayoutsUsd)) : "—", note: `All time · ${stats?.payoutsCount ?? 0} payouts`, icon: "issued" as const },
    { label: "Avg. Payout Time", value: stats?.avgPayoutSeconds != null ? statText(durationParts(stats.avgPayoutSeconds)) : "—", note: "All time, request to on-chain", icon: "time" as const },
  ];

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["payouts"] });
    void queryClient.invalidateQueries({ queryKey: ["trading", "accounts"] });
  };

  return (
    <div className="mt-[37px] flex flex-col gap-[16px]">
      <div className="grid gap-[16px] md:grid-cols-3">
        {overview.map((c) => (
          <OverviewCard key={c.label} {...c} />
        ))}
      </div>

      <LifetimeStats wide />

      <div className="grid gap-[16px] xl:grid-cols-[minmax(0,374fr)_minmax(0,720fr)]">
        <div className="flex flex-col gap-[16px]">
          <BalanceCard label="Withdrawable Profits" value={withdrawable} note="Available for payout request" />
          <BalanceCard label="Sub-Account Profit" value={subProfit} note={`Across ${funded.length} funded account${funded.length === 1 ? "" : "s"}`} />
        </div>
        <RequestPayout funded={funded} eligibility={eligibility} onDone={refresh} />
      </div>

      <History rows={history} />
    </div>
  );
}
