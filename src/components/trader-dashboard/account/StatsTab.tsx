import { cn } from "@/lib/utils";
import { averageHold, holdBuckets, marketBreakdown, paceDiscipline, resultBreakdown, sides, winLossSplit, type StatLine } from "./data";
import { StatTiles } from "./EquityTab";
import { Card, GoldChip, MarketIcon, toneText, usd } from "./ui";
import { useRiskEvents } from "@/components/terminal/tradingApi";
import { breakEvenCount, marketStats, num, sideStats, type LiveAccountData } from "./accountApi";

function StatList({ rows }: { rows: StatLine[] }) {
  return (
    <dl className="px-[13px] pb-[6px]">
      {rows.map((r) => (
        <div key={r.label} className="flex h-[40px] items-center justify-between border-b-[0.7px] border-white/[0.06] px-[9px] text-[12px] last:border-b-0">
          <dt className="text-white/50">{r.label}</dt>
          <dd className={toneText(r.tone)}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One colour per holding-time bucket; the summary bar and the row dots use the same colours. */
const BUCKET_COLORS = ["#5B86F5", "#47A847", "#2BB3A3", "#9B7BF5", "#E8C547", "#F5A623", "#C71919"];

/** Live: closed trades sorted into the same holding-time buckets, from their real open -> close time. */
function liveHoldBuckets(durations: number[]) {
  const edges = [60, 300, 900, 3_600, 14_400, 86_400, Infinity];
  const buckets = holdBuckets.map((b) => ({ label: b.label, count: 0 }));
  for (const d of durations) buckets[edges.findIndex((e) => d < e)].count += 1;
  const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const m = Math.round(avg / 60);
  const average = !durations.length ? "—" : avg < 60 ? `${Math.round(avg)}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
  return { buckets, average };
}

function HoldingTime({ buckets = holdBuckets, average = averageHold }: { buckets?: { label: string; count: number }[]; average?: string } = {}) {
  const holdBuckets = buckets;
  const averageHold = average;
  const total = holdBuckets.reduce((s, b) => s + b.count, 0);
  const common = holdBuckets.reduce((a, b) => (b.count > a.count ? b : a));
  return (
    <Card
      strip
      title="Holding time"
      subtitle="How long positions stay open"
      action={<GoldChip>Most common: {total ? common.label : "—"}</GoldChip>}
      bodyClassName="px-[16px] pb-[20px]"
    >
      <div className="flex gap-[40px] pt-[18px]">
        <div>
          <p className="text-[12px] uppercase text-white/50">Average hold</p>
          <p className="mt-[2px] text-[30px] leading-[1.2] tracking-[-0.6px] text-[#C9B27A] sm:text-[36px]">{averageHold}</p>
        </div>
        <div>
          <p className="text-[12px] uppercase text-white/50">Trades measured</p>
          <p className="mt-[2px] text-[30px] leading-[1.2] tracking-[-0.6px] text-white sm:text-[36px]">{total}</p>
        </div>
      </div>

      {/* Distribution bar: each bucket's share, in its colour (Figma: orange 4–24h, red over 24h). */}
      <div role="img" aria-label={total ? holdBuckets.filter((b) => b.count).map((b) => `${b.label} ${Math.round((b.count / total) * 100)}%`).join(", ") : "No closed trades yet"} className="mt-[18px] flex h-[6px] gap-[3px]">
        {holdBuckets.map((b, i) =>
          b.count ? <span key={b.label} className="h-full" style={{ flexGrow: b.count, background: BUCKET_COLORS[i] }} /> : null,
        )}
      </div>

      <ul className="mt-[14px] border-t-[0.7px] border-white/[0.13]">
        {holdBuckets.map((b, i) => {
          const pct = total ? Math.round((b.count / total) * 100) : 0;
          return (
            <li key={b.label} className="grid h-[46px] grid-cols-[92px_1fr_28px_40px] items-center gap-x-[12px] border-b-[0.7px] border-white/[0.06] text-[12px] last:border-b-0 sm:grid-cols-[108px_1fr_28px_40px]">
              {/* Figma: square colour key; buckets with no trades are dimmed */}
              <span className={cn("flex items-center gap-[8px]", b.count ? "text-white" : "text-white/30")}>
                <span aria-hidden className={cn("h-[6px] w-[6px] shrink-0", !b.count && "opacity-40")} style={{ background: BUCKET_COLORS[i] }} />
                {b.label}
              </span>
              <span aria-hidden className="h-[4px] rounded-full bg-white/[0.06]">
                <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: BUCKET_COLORS[i] }} />
              </span>
              <span className={cn("text-right", b.count ? "text-white" : "text-white/30")}>{b.count}</span>
              <span className={cn("text-right", b.count ? "text-white" : "text-white/30")}>{pct}%</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

type SideRow = { side: string; closed: number; result: string; hitRate: string; avg: string; tone: "green" | "red" };

function SideCard({ s }: { s: SideRow }) {
  return (
    <Card title={s.side} action={<span className="pt-[2px] text-[12px] text-white/50">{s.closed} closed</span>} bodyClassName="px-[16px] pb-[16px]">
      <p className={cn("text-[34px] leading-[1.2] tracking-[-0.7px] sm:text-[40px]", toneText(s.tone))}>{s.result}</p>
      <dl className="mt-[12px] text-[12px]">
        <div className="flex justify-between border-b-[0.7px] border-white/[0.13] pb-[9px]">
          <dt className="text-white/50">Hit rate</dt>
          <dd className="text-white">{s.hitRate}</dd>
        </div>
        <div className="flex justify-between pt-[9px]">
          <dt className="text-white/50">Avg per trade</dt>
          <dd className={toneText(s.tone)}>{s.avg}</dd>
        </div>
      </dl>
    </Card>
  );
}

const MB_COLS = "grid grid-cols-[minmax(110px,1.4fr)_minmax(110px,1.2fr)_0.7fr_0.8fr_0.8fr_0.9fr] items-center gap-x-[12px]";

type BreakdownRow = { market: string; volume: string; share: string; trades: number; winRate: string; costs: string; net: number };

function MarketBreakdown({ rows = marketBreakdown, subtitle = "Volume, costs and result per market" }: { rows?: BreakdownRow[]; subtitle?: string }) {
  return (
    <Card title="Market breakdown" subtitle={subtitle}>
      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          <div className={cn(MB_COLS, "h-[47px] bg-white/[0.04] px-[16px] text-[12px] text-white/50")}>
            <span>Market</span>
            <span>Volume</span>
            <span>Trades</span>
            <span>Win rate</span>
            <span>Costs</span>
            <span className="text-right">Net PnL</span>
          </div>
          <ul>
            {rows.map((m) => (
              <li key={m.market} className={cn(MB_COLS, "h-[68px] border-t-[0.7px] border-white/[0.06] px-[16px] text-[13px] text-white")}>
                <span className="flex items-center gap-[7px]">
                  <MarketIcon market={m.market} />
                  {m.market}
                </span>
                <span>
                  <span className="block">{m.volume}</span>
                  <span className="block text-[11px] text-white/50">{m.share}</span>
                </span>
                <span>{m.trades}</span>
                <span>{m.winRate}</span>
                <span>{m.costs}</span>
                <span className={cn("text-right", m.net >= 0 ? "text-[#47a847]" : "text-[#C71919]")}>{usd(m.net, true)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}

const EVENT_TEXT: Record<string, string> = {
  DAILY_LOSS_BREACH: "Breach detected: daily loss limit",
  MAX_DRAWDOWN_BREACH: "Breach detected: max drawdown limit",
  FORCED_CLOSE: "Positions force-closed after the breach",
  LIQUIDATION: "Liquidation",
  PROFIT_TARGET_REACHED: "Profit target reached",
  PASS_CANDIDATE: "Pass check",
  ACCOUNT_PASSED: "Account passed",
  DAILY_RESET: "Daily reset",
  STALE_PRICE_BLOCK: "Evaluation paused: delayed prices",
  MANUAL_LOCK: "Account locked by the risk team",
  BACKSTOP_PENDING: "Close-out pending (backstop)",
  BACKSTOP_SETTLED: "Close-out settled (backstop)",
  PROTECTIVE_EXIT_PENDING: "TP / SL close pending",
  FUNDING_BREACH: "Funding / payout moved equity",
};
/** Short committed reason / status of an event, when the engine stored one. */
const eventDetail = (d: unknown) => {
  const x = (d ?? {}) as Record<string, unknown>;
  const parts = [x.outcome, x.status, x.reason].filter((v) => typeof v === "string") as string[];
  return parts.map((p) => p.toLowerCase().replace(/_/g, " ")).join(" · ");
};
const eventText = (type: string) => EVENT_TEXT[type] ?? type.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Risk and breach history written by the risk engine (newest first). */
function RiskEvents({ accountId }: { accountId: string }) {
  const q = useRiskEvents(accountId, 15);
  // The same event can arrive twice across refreshes: one row per id
  const items = [...new Map((q.data?.items ?? []).map((e) => [e.id, e])).values()];
  return (
    <Card title="Risk events" subtitle="Breaches, passes and limit changes on this account" bodyClassName="border-t-[0.7px] border-white/[0.06]">
      {items.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-white/50">{q.isPending ? "Loading…" : "No risk events yet."}</p>
      ) : (
        <ul>
          {items.map((e) => (
            <li key={e.id} className="flex min-h-[48px] items-center justify-between gap-[12px] py-[6px] border-b-[0.7px] border-white/[0.06] px-[16px] text-[13px] last:border-b-0">
              <span className="min-w-0">
                <span className="block text-white">{eventText(e.type)}</span>
                {eventDetail(e.details) && <span className="block truncate text-[11px] text-white/50">{eventDetail(e.details)}</span>}
              </span>
              <span className="shrink-0 text-white/50">{e.createdAt.slice(0, 19).replace("T", " ")} UTC</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function LiveStats({ live }: { live: LiveAccountData }) {
  const { perf, overview, history } = live;
  const trades = history?.trades ?? [];
  const totals = history?.totals;
  const start = num(live.meta.startingBalance);
  const gross = totals ? num(totals.grossRealizedPnl) : num(perf?.netRealizedPnl) + num(perf?.totalFees);
  const fees = totals ? num(totals.fees) : num(perf?.totalFees);
  const net = totals ? num(totals.netTradingResult) : num(perf?.netRealizedPnl);
  const funding = num(totals?.funding);
  const ledger = num(totals?.ledgerResult);
  const other = num(totals?.otherAdjustments);
  const tone = (v: number): "green" | "red" | undefined => (v > 0 ? "green" : v < 0 ? "red" : undefined);
  const signed = (v: number) => usd(v, true);
  const optional = (v: string | null | undefined, f: (x: number) => string) => (v == null ? "—" : f(num(v)));

  // Trading-only metrics are kept apart from the account's total (ledger) result
  const breakdown = [
    { label: "Gross realized P&L", value: signed(gross), tone: tone(gross) },
    { label: "Trading fees", value: usd(fees) },
    { label: "Net Trading Result", value: signed(net), tone: tone(net), sub: "Gross minus all fees" },
    {
      label: "Funding",
      value: signed(funding),
      tone: tone(funding),
      sub: totals ? `Account result ${signed(ledger)}${Math.abs(other) >= 0.005 ? ` (incl. ${signed(other)} payouts / adjustments)` : ""}` : undefined,
    },
  ];
  const split: StatLine[] = [
    { label: "Winners", value: String(perf?.wins ?? 0) },
    { label: "Losers", value: String(perf?.losses ?? 0) },
    { label: "Break-even closes (not a win or loss)", value: String(breakEvenCount(trades)) },
    { label: "Average winner (gross)", value: optional(perf?.averageWin, signed), tone: "green" },
    { label: "Average loser (gross)", value: optional(perf?.averageLoss, (v) => signed(-v)), tone: "red" },
    { label: "Best trade (gross)", value: signed(num(perf?.largestWin)), tone: "green" },
    { label: "Worst trade (gross)", value: signed(-num(perf?.largestLoss)), tone: "red" },
    { label: "Expectancy (net of closing fee, per close)", value: optional(perf?.expectancy, signed), tone: tone(num(perf?.expectancy)) },
    { label: "Payoff ratio (avg gross win ÷ loss)", value: perf?.payoffRatio ?? "—" },
  ];
  const volume = marketStats(trades).reduce((sum, m) => sum + m.volume, 0);
  const pace: StatLine[] = [
    { label: "Volume (closed trades, in + out)", value: usd(volume) },
    { label: "Closed trades", value: String(trades.length || perf?.closes || 0) },
    { label: "Open right now", value: String(overview?.positions.length ?? 0) },
    { label: "Active days", value: String(perf?.tradingDays ?? 0) },
    { label: "Profitable days", value: String(perf?.profitableDays ?? 0) },
    { label: "Return on size (net trading)", value: start > 0 ? `${net >= 0 ? "+" : ""}${((net / start) * 100).toFixed(2)}%` : "—", tone: tone(net) },
    { label: "Deepest pullback (realized, peak to trough)", value: perf ? `-${usd(num(perf.maxRealizedDrawdown))}${perf.maxRealizedDrawdownPct ? ` (${perf.maxRealizedDrawdownPct}%)` : ""}` : "—", tone: "red" },
    { label: "Longest streaks (wins / losses)", value: `${perf?.maxConsecutiveWins ?? 0}W / ${perf?.maxConsecutiveLosses ?? 0}L` },
  ];

  const sd = sideStats(trades);
  const sideRows: SideRow[] = (["Long", "Short"] as const).map((k) => ({
    side: `${k} side`,
    closed: sd[k].closed,
    result: signed(sd[k].net),
    hitRate: sd[k].closed ? `${((sd[k].wins / sd[k].closed) * 100).toFixed(1)}%` : "—",
    avg: sd[k].closed ? signed(sd[k].net / sd[k].closed) : "—",
    tone: sd[k].net >= 0 ? "green" : "red",
  }));

  const ms = marketStats(trades);
  const totalVolume = ms.reduce((sum, m) => sum + m.volume, 0);
  const rows: BreakdownRow[] = ms.map((m) => ({
    market: m.market,
    volume: usd(m.volume),
    share: `${totalVolume > 0 ? ((m.volume / totalVolume) * 100).toFixed(1) : "0.0"}% of total`,
    trades: m.trades,
    winRate: m.trades ? `${((m.wins / m.trades) * 100).toFixed(1)}%` : "—",
    costs: usd(m.fees),
    net: m.net,
  }));

  return (
    <div className="flex flex-col gap-[16px]">
      <StatTiles items={breakdown} />
      <div className="grid gap-[16px] lg:grid-cols-2">
        <Card strip title="Win / loss split" subtitle="How your trades resolve" bodyClassName="pt-[6px]">
          <StatList rows={split} />
        </Card>
        <Card strip title="Pace & discipline" subtitle="Activity across the account" bodyClassName="pt-[6px]">
          <StatList rows={pace} />
        </Card>
      </div>
      {/* Real open -> close times of the closed trades */}
      <HoldingTime {...liveHoldBuckets(trades.flatMap((t) => (t.durationSec != null ? [t.durationSec] : [])))} />
      <div className="grid gap-[16px] lg:grid-cols-2">
        {sideRows.map((r) => (
          <SideCard key={r.side} s={r} />
        ))}
      </div>
      <MarketBreakdown rows={rows} subtitle="All closed trades · costs = entry + exit fees · net after fees and funding" />
      {totals && Math.abs(num(totals.openPositionFees)) >= 0.005 && (
        <p className="text-[11px] text-white/40">Entry fees of positions still open ({usd(num(totals.openPositionFees))}) join a trade when it closes, so the market rows add up to the net trading result minus them.</p>
      )}
      <RiskEvents accountId={live.meta.id} />
      {perf?.truncated && <p className="text-[11px] text-white/40">Win / loss metrics cover the newest {perf.sampledFills} of {perf.totalFills} fills.</p>}
      {trades.length > 0 ? null : <p className="text-[12px] text-white/40">Statistics appear after your first closed trade.</p>}
    </div>
  );
}

/** Figma "Stats & Discipline" tab (frame 1669:2356). `live` = the selected real account; without it the demo numbers show. */
export function StatsTab({ live }: { live?: LiveAccountData | null }) {
  if (live) return <LiveStats live={live} />;
  return (
    <div className="flex flex-col gap-[16px]">
      <StatTiles items={resultBreakdown.map((r) => ({ label: r.label, value: r.value, tone: "tone" in r ? r.tone : undefined }))} />
      <div className="grid gap-[16px] lg:grid-cols-2">
        <Card strip title="Win / loss split" subtitle="How your trades resolve" bodyClassName="pt-[6px]">
          <StatList rows={winLossSplit} />
        </Card>
        <Card strip title="Pace & discipline" subtitle="Activity across the account" bodyClassName="pt-[6px]">
          <StatList rows={paceDiscipline} />
        </Card>
      </div>
      <HoldingTime />
      <div className="grid gap-[16px] lg:grid-cols-2">
        {sides.map((s) => (
          <SideCard key={s.side} s={s} />
        ))}
      </div>
      <MarketBreakdown />
    </div>
  );
}
