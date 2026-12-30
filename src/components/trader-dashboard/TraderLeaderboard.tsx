"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { Panel } from "@/components/affiliate-dashboard/Panel";
import { Avatar, LeaderboardHeader } from "@/components/affiliate-dashboard/Leaderboard";
import { TRADER_BASE, type TraderRow } from "./data";
import { useLeaderboard, type LeaderRow } from "./leaderboardApi";
import { DEFAULT_AVATAR } from "./traderApi";

// Net result after fees, to the cent: a fee-only result shows as e.g. -$0.57, never "-$0"
const usd = (v: number) => `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const vol = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${Math.round(v)}`);
const toRow = (r: LeaderRow): TraderRow => ({ rank: r.rank, name: r.name, avatar: r.avatar ?? DEFAULT_AVATAR, pnl: usd(r.pnl), winRate: r.winRatePct == null ? "—" : `${r.winRatePct.toFixed(2)}%`, volume: vol(r.volume), trades: r.trades });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const COLS = {
  card: "grid grid-cols-[44px_minmax(96px,1fr)_76px_64px_60px_40px] items-center gap-x-[6px]",
  page: "grid grid-cols-[56px_minmax(120px,1.6fr)_1fr_1fr_1fr_88px] items-center gap-x-[10px]",
};

function Row({ t, you, cols }: { t: TraderRow; you?: boolean; cols: string }) {
  return (
    <li
      className={cn(
        cols,
        "h-[48px] text-[13px] leading-normal",
        you ? "border-l-2 border-gold-accent bg-[linear-gradient(90deg,rgba(153,128,74,0.15),rgba(153,128,74,0))] pl-[10px] pr-[12px]" : "border-b-[0.7px] border-white/[0.13] px-[12px]",
      )}
    >
      <span className="text-[12px] text-white/50">{String(t.rank).padStart(2, "0")}</span>
      <span className="flex min-w-0 items-center gap-[7px] text-white">
        <Avatar src={t.avatar} />
        <span className="truncate">{t.name}</span>
      </span>
      <span className={t.pnl.startsWith("-") ? "text-[#E14040]" : "text-[#1CB75A]"}>{t.pnl}</span>
      <span className="text-white/70">{t.winRate}</span>
      <span className="text-white/70">{t.volume}</span>
      <span className="text-right text-[#1CB75A]">{t.trades}</span>
    </li>
  );
}

/**
 * Trader leaderboard: shared podium header, PnL / Win Rate / Volume / Trades table, your position.
 * `page` = full-width "Top Performers" page (bigger podium, all rows); default = Home card (top 3 + View Leaderboard).
 */
export function TraderLeaderboard({ page }: { page?: boolean }) {
  // Live ranking (GET /trading/leaderboard): podium = top 3, table from 4th place, plus your own position
  const { data, isPending } = useLeaderboard();
  const all = data?.rows ?? [];
  const period = data ? `${day(data.period.from)} – ${day(data.period.to)}, ${new Date(data.period.to).getFullYear()}` : "Last 15 days";
  const podium = [all[1], all[0], all[2]].flatMap((r, i) => (r ? [{ place: [2, 1, 3][i], name: r.name, avatar: r.avatar ?? DEFAULT_AVATAR, earning: usd(r.pnl) }] : []));
  const rows = all.slice(3).map(toRow);
  const you = data?.you ? toRow(data.you) : null;
  const cols = page ? COLS.page : COLS.card;
  const shown = page ? rows : rows.slice(0, 3);

  return (
    <Panel className="flex flex-col pb-[16px]">
      <LeaderboardHeader period={period} podium={podium} large={page} />

      {/* Six columns do not fit a phone: the table scrolls sideways. Card min width = fixed columns + gaps + padding (444px), so row lines reach the last column. */}
      <div className="overflow-x-auto">
        <div className={page ? "min-w-[560px]" : "min-w-[444px]"}>
          <div className={cn(cols, "h-[42px] bg-ink px-[12px] text-[11px] leading-[1.3] text-white/30")}>
            <span>Rank</span>
            <span>Trader</span>
            <span>PnL</span>
            <span>Win Rate</span>
            <span>Volume</span>
            <span className="text-right">{page ? "Total Trades" : "Trades"}</span>
          </div>
          <ol className="px-[4px]">
            {shown.map((t) => (
              <Row key={t.rank} t={t} cols={cols} />
            ))}
          </ol>
          {all.length <= 3 && (
            <p className="px-[16px] py-[14px] text-[12px] text-white/40">{isPending ? "Loading the ranking…" : all.length ? "No more traders ranked in this period." : "No closed trades in the last 15 days yet."}</p>
          )}

          <p className="mt-[20px] px-[16px] text-[12px] leading-[1.3] text-white/30">Your position</p>
          <ol className="mt-[10px] px-[4px]">
            {you ? <Row t={you} you cols={cols} /> : <li className="px-[16px] py-[10px] text-[12px] text-white/40">Close a trade to get ranked.</li>}
          </ol>
        </div>
      </div>

      {!page && (
        <div className="px-[16px] pt-[16px]">
          <Link
            href={`${TRADER_BASE}/leaderboard`}
            className="flex h-[41px] w-full items-center justify-center border-[0.57px] border-white/[0.06] bg-white/[0.06] text-[13px] text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold-accent"
          >
            View Leaderboard
          </Link>
        </div>
      )}
    </Panel>
  );
}
