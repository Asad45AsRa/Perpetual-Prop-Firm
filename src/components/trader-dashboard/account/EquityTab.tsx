"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { tabChip } from "@/components/affiliate-dashboard/Panel";
import {
  BALANCE_RANGES,
  CALENDAR_START,
  CALENDAR_TODAY,
  calendarPnl,
  equityStats,
  livePositions,
  marketMix,
  realizedBalance,
  riskRules,
  unrealized,
  type BalanceRange,
  type Position,
} from "./data";
import { BLUE, BigRing, Card, GREEN, GoldChip, MarketIcon, RED, SideChip, usd } from "./ui";
import { dailyPnlMap, livePositions as toLivePositions, marketStats, num, realizedBalanceSeries, type LiveAccountData } from "./accountApi";

type SeriesPoint = { day?: string; date: string; balance: number };

/** Four Figma stat tiles (label caps, value, muted note, bottom rule). */
export function StatTiles({ items }: { items: { label: string; value: string; sub?: string; tone?: "green" | "red" }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-[16px] lg:grid-cols-4">
      {items.map((s) => (
        <div key={s.label} className="border-b-[1.5px] border-gold-accent bg-white/[0.06] px-[15px] pb-[13px] pt-[15px]">
          <dt className="text-[13px] uppercase leading-[1.3] text-white/60 sm:text-[14px]">{s.label}</dt>
          <dd className={cn("mt-[3px] text-[18px] leading-[1.3] sm:text-[20px]", s.tone === "green" ? "text-[#1CB75A]" : s.tone === "red" ? "text-[#E14040]" : "text-white")}>{s.value}</dd>
          {s.sub && <dd className="mt-[3px] text-[12px] leading-[1.3] text-white/50 sm:text-[13px]">{s.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

const RANGE_DAYS: Record<BalanceRange, number> = { All: Infinity, "1d": 2, "7d": 6, "30d": 30 };

/** Live points inside the range (by UTC date). With no change inside it, the balance carried into it is shown as one point. */
function inRange(series: SeriesPoint[], range: BalanceRange) {
  if (RANGE_DAYS[range] === Infinity) return series;
  const days = range === "1d" ? 1 : range === "7d" ? 7 : 30;
  const from = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const pts = series.filter((p) => (p.day ?? "") >= from);
  return pts.length > 0 ? pts : series.slice(-1);
}

/** Round axis step (1, 2 or 5 times a power of ten) that gives about four intervals over `span`. */
function niceStep(span: number) {
  const raw = Math.max(span, 1) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * mag).find((v) => v >= raw) ?? mag * 10;
}

function BalanceChart({ series, state }: { series?: SeriesPoint[]; state?: "loading" | "error" | "ready" }) {
  const [range, setRange] = useState<BalanceRange>("All");
  const [hover, setHover] = useState<number | null>(null);
  const gradId = useId();
  // Live: the ledger balance at the end of each UTC day in the range. Demo: the Figma sample.
  const pts: SeriesPoint[] = series ? inRange(series, range) : realizedBalance.slice(0, Math.min(realizedBalance.length, RANGE_DAYS[range]));
  const dataMin = Math.min(...pts.map((p) => p.balance));
  const dataMax = Math.max(...pts.map((p) => p.balance));
  // Demo (Figma axis): 95k–110k in 5k steps, widened only if the data leaves it. Live: an axis that fits the account size.
  const step = series ? niceStep(dataMax - dataMin || dataMax * 0.02) : 5000;
  const lo = series ? Math.floor(dataMin / step) * step : Math.min(95_000, Math.floor(dataMin / 5000) * 5000);
  const hiRaw = series ? Math.ceil(dataMax / step) * step : Math.max(110_000, Math.ceil(dataMax / 5000) * 5000);
  const hi = hiRaw === lo ? lo + step : hiRaw;
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => hi - i * step);
  const n = pts.length;
  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.balance)}`).join(" ");
  const area = `${line} L${x(n - 1)},${y(lo)} L${x(0)},${y(lo)} Z`;
  const every = Math.max(1, Math.ceil(n / 6));

  return (
    <Card
      title="Realized balance"
      className="min-w-0"
      action={
        <div role="tablist" aria-label="Range" className="flex gap-[9px]">
          {BALANCE_RANGES.map((r) => (
            <button key={r} role="tab" type="button" aria-selected={range === r} onClick={() => setRange(r)} className={tabChip(range === r)}>
              {r}
            </button>
          ))}
        </div>
      }
      bodyClassName="px-[16px] pb-[16px]"
    >
      <figure aria-label={`Realized balance ${usd(pts[0].balance)} to ${usd(pts[n - 1].balance)} over ${n} days`} className="grid grid-cols-[56px_1fr]">
        <div aria-hidden className="relative h-[208px]">
          {ticks.map((t) => (
            <span key={t} className="absolute left-0 -translate-y-1/2 text-[12px] leading-none text-white/30" style={{ top: `${y(t)}%` }}>
              {t.toLocaleString("en-US")}
            </span>
          ))}
        </div>
        <div>
          <div aria-hidden className="relative h-[208px]">
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-white/[0.1]" style={{ top: `${y(t)}%` }} />
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#99804A" stopOpacity="0.35" />
                  <stop offset="45%" stopColor="#99804A" stopOpacity="0" />
                </linearGradient>
              </defs>
              {n > 1 && <path d={area} fill={`url(#${gradId})`} />}
              {n > 1 && <path d={line} fill="none" stroke="#C9B27A" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
            </svg>
            {/* Point markers (always visible for a single day, otherwise the hovered / latest one) */}
            {pts.map((p, i) =>
              n === 1 || i === hover || (hover === null && i === n - 1) ? (
                <span key={p.date + i} aria-hidden className="absolute h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-[#C9B27A]" style={{ left: `${x(i)}%`, top: `${y(p.balance)}%` }} />
              ) : null,
            )}
            {hover !== null && pts[hover] && (
              <span className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap bg-ink/90 px-[8px] py-[4px] text-[11px] text-white" style={{ left: `${Math.min(85, Math.max(15, x(hover)))}%`, top: 0 }}>
                {pts[hover].date}: {usd(pts[hover].balance)}
              </span>
            )}
            {/* Hover targets, one band per point */}
            <div className="absolute inset-0 flex" onMouseLeave={() => setHover(null)}>
              {pts.map((p, i) => (
                <span key={p.date + i} className="h-full flex-1" onMouseEnter={() => setHover(i)} />
              ))}
            </div>
            {state === "loading" && <p className="absolute inset-0 flex items-center justify-center text-[12px] text-white/50">Loading balance…</p>}
            {state === "error" && <p className="absolute inset-0 flex items-center justify-center text-[12px] text-[#E14040]">Balance history could not be loaded.</p>}
          </div>
          <div aria-hidden className="relative mt-[10px] h-[14px]">
            {pts.map((p, i) =>
              (i % every === 0 && n - 1 - i >= every / 2) || i === n - 1 ? (
                <span
                  key={p.date}
                  className={cn("absolute whitespace-nowrap text-[12px] leading-none text-white/30", i === 0 ? "" : i === n - 1 ? "-translate-x-full" : "-translate-x-1/2")}
                  style={{ left: `${x(i)}%` }}
                >
                  {p.date}
                </span>
              ) : null,
            )}
          </div>
        </div>
      </figure>
      <p className="mt-[26px] text-[12px] leading-[1.4] text-white/50">
        Ledger balance at the end of each UTC day: settled P&amp;L, fees, funding and disclosed adjustments. The last point is the booked balance; open-position P&amp;L is in current equity.
      </p>
    </Card>
  );
}

/** Time until the next 00:00 UTC daily reset, refreshed every minute. Empty on the server to avoid a hydration mismatch. */
function useDailyReset() {
  const [label, setLabel] = useState("");
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      const mins = Math.max(0, Math.floor((next - now.getTime()) / 60_000));
      setLabel(`${Math.floor(mins / 60)}h ${mins % 60}m`);
    };
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);
  return label;
}

function RuleRow({ label, pct, color, lines }: { label: string; pct: number; color: string; lines: { text: string; className?: string }[] }) {
  return (
    <div className="flex items-center gap-[16px] px-[16px] py-[14px]">
      <BigRing pct={pct} color={color} label={label} />
      <div>
        <p className="text-[14px] leading-[1.3] text-white">{label}</p>
        {lines.map((l) => (
          <p key={l.text} className={cn("mt-[3px] text-[12px] leading-[1.3]", l.className ?? "text-white/50")}>
            {l.text}
          </p>
        ))}
      </div>
    </div>
  );
}

/**
 * Rules card from the risk engine, applied to the SAME equity as the Equity tile (rooms = equity - floor; floors only move at
 * the daily reset). A room below 0 is shown as the signed distance past the limit; what can still be lost is never below 0.
 */
function liveRules(risk: NonNullable<LiveAccountData["risk"]>, equity: number | null) {
  const eq = equity ?? num(risk.equity);
  const dayStart = num(risk.dailyLoss.dayStartBalance);
  const start = num(risk.startingBalance);
  const allowance = num(risk.dailyLoss.allowance) || 1;
  const ddLimit = num(risk.staticDrawdown.limit) || 1;
  const loss = equity !== null ? Math.max(0, dayStart - eq) : num(risk.dailyLoss.lossToday);
  const ddLoss = equity !== null && start > 0 ? Math.max(0, start - eq) : num(risk.staticDrawdown.loss);
  const room = (floor: string | undefined, fallback: string | undefined) => (floor !== undefined ? eq - num(floor) : num(fallback));
  const left = (r: number) => (r >= 0 ? { text: `${usd(r).replace(".00", "")} left` } : { text: `${usd(-r).replace(".00", "")} below the limit · 0 left`, danger: true });
  const closedNet = num(risk.profitTarget.eligibleClosedNet ?? risk.profitTarget.profit);
  const projected = num(risk.profitTarget.projectedProgressPct ?? risk.profitTarget.progressPct);
  return {
    startOfDayBalance: dayStart,
    daily: { pct: Math.min(100, Math.round((loss / allowance) * 100)), today: `${loss > 0 ? "-" : ""}${usd(loss)} today`, ...withDanger(left(room(risk.dailyLoss.floor, risk.dailyLoss.room))) },
    max: { pct: Math.min(100, Math.round((ddLoss / ddLimit) * 100)), total: `${ddLoss > 0 ? "-" : ""}${usd(ddLoss)} total`, ...withDanger(left(room(risk.staticDrawdown.floor, risk.staticDrawdown.room))) },
    target: {
      // Official progress: eligible CLOSED net / target (0% while it is negative)
      pct: Math.round(num(risk.profitTarget.progressPct)),
      reached: `${usd(closedNet, true).replace(".00", "")} closed net`,
      reachedNegative: closedNet < 0,
      toGo: risk.profitTarget.enabled === false ? "No target in this stage" : `${usd(num(risk.profitTarget.remaining)).replace(".00", "")} to go`,
      projected: risk.profitTarget.enabled === false ? null : `If closed now: ${projected.toFixed(1)}% · ${usd(num(risk.profitTarget.projectedRemaining ?? risk.profitTarget.remaining)).replace(".00", "")} to go`,
    },
  };
}
const withDanger = (l: { text: string; danger?: boolean }) => ({ left: l.text, leftDanger: !!l.danger });

function RiskRules({ accountName, risk, equity = null }: { accountName: string; risk?: LiveAccountData["risk"]; equity?: number | null }) {
  const reset = useDailyReset();
  const r: {
    startOfDayBalance: number;
    daily: { pct: number; today: string; left: string; leftDanger?: boolean };
    max: { pct: number; total: string; left: string; leftDanger?: boolean };
    target: { pct: number; reached: string; reachedNegative?: boolean; toGo: string; projected?: string | null };
  } = risk ? liveRules(risk, equity) : riskRules;
  return (
    <Card
      title="Risk & Rules"
      subtitle={accountName}
      action={
        <GoldChip>
          <RotateCcw aria-hidden className="h-[14px] w-[14px]" />
          Daily reset {reset || "—"}
        </GoldChip>
      }
      bodyClassName="border-t-[0.7px] border-white/[0.06]"
    >
      <RuleRow
        label="Daily Drawdown"
        pct={r.daily.pct}
        color={BLUE}
        lines={[{ text: r.daily.today }, { text: r.daily.left, className: r.daily.leftDanger ? "text-[#E14040]" : "text-[#3253F5]" }]}
      />
      <div className="flex items-center justify-between bg-ink/60 px-[16px] py-[10px] text-[12px]">
        <span className="text-white/40">Start of the day balance</span>
        <span className="text-[14px] text-white">{usd(r.startOfDayBalance).replace(".00", "")}</span>
      </div>
      <RuleRow label="Max Drawdown" pct={r.max.pct} color={RED} lines={[{ text: r.max.total }, { text: r.max.left, className: r.max.leftDanger ? "text-[#E14040]" : "text-[#E14040]" }]} />
      <div className="mx-[16px] border-t-[0.7px] border-white/[0.06]" />
      <RuleRow
        label="Profit Target"
        pct={r.target.pct}
        color={GREEN}
        lines={[
          // A negative closed net is a loss colour, never green
          { text: r.target.reached, className: r.target.reachedNegative ? "text-[#E14040]" : "text-[#1CB75A]" },
          { text: r.target.toGo, className: "text-white" },
          ...(r.target.projected ? [{ text: r.target.projected }] : []),
        ]}
      />
    </Card>
  );
}

/** Share a position/trade: native share sheet where available, otherwise copy a one-line summary. */
export function useShare() {
  const [notice, setNotice] = useState("");
  const share = async (text: string) => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Perpeye trade", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setNotice("Trade summary copied to clipboard.");
    } catch {
      // user dismissed the share sheet, or clipboard blocked
      setNotice("");
    }
    setTimeout(() => setNotice(""), 2500);
  };
  return { share, notice };
}

const POS_COLS = "grid grid-cols-[minmax(150px,1.5fr)_92px_60px_1fr_1fr_1.3fr_80px_48px] items-center gap-x-[12px]";

function LivePositions({ rows = livePositions, unrealizedPnl = unrealized }: { rows?: Position[]; unrealizedPnl?: number }) {
  const { share, notice } = useShare();
  const summary = (p: Position) =>
    `${p.side} ${p.market} ${p.leverage}× · size ${p.size} · entry ${usd(p.entry)} · mark ${usd(p.mark)} · PnL ${usd(p.pnl, true)} (${p.roe >= 0 ? "+" : ""}${p.roe}%)`;

  return (
    <Card
      title="Live positions"
      subtitle={`${rows.length} open now`}
      action={<GoldChip>Unrealized {usd(unrealizedPnl, true)}</GoldChip>}
    >
      <div className="overflow-x-auto">
        <div className="min-w-[860px]">
          <div className={cn(POS_COLS, "h-[48px] bg-white/[0.04] px-[16px] text-[12px] text-white/50")}>
            <span>Market</span>
            <span>Direction</span>
            <span>Size</span>
            <span>Entry</span>
            <span>Mark</span>
            <span>PnL (RoE%)</span>
            <span>Opened</span>
            <span className="text-right">Share</span>
          </div>
          <ul>
            {rows.map((p) => (
              <li key={p.id} className={cn(POS_COLS, "h-[63px] border-t-[0.7px] border-white/[0.06] px-[16px] text-[14px] text-white/80")}>
                <span className="flex items-center gap-[7px]">
                  <MarketIcon market={p.market} />
                  <span>
                    <span className="flex items-center gap-[6px] text-white">
                      {p.market}
                      <span className="bg-white/[0.1] px-[3px] text-[9px] leading-[12px] text-white/80">{p.leverage}×</span>
                    </span>
                    <span className="block text-[11px] leading-[1.3] text-white/50">Perpetual USD</span>
                  </span>
                </span>
                <span>
                  <SideChip side={p.side} />
                </span>
                <span>{p.size}</span>
                <span>{usd(p.entry)}</span>
                <span>{usd(p.mark)}</span>
                <span className={p.pnl >= 0 ? "text-[#1CB75A]" : "text-[#E14040]"}>
                  {usd(p.pnl, true).replace("+", "")} ({p.roe >= 0 ? "+" : ""}
                  {p.roe}%)
                </span>
                <span>{p.opened}</span>
                <span className="text-right">
                  <button
                    type="button"
                    onClick={() => share(summary(p))}
                    aria-label={`Share ${p.side} ${p.market} position`}
                    className="inline-flex h-[30px] w-[30px] items-center justify-center text-white/70 transition-colors hover:text-white"
                  >
                    <Download aria-hidden className="h-[18px] w-[18px]" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {rows.length === 0 && <p className="border-t-[0.7px] border-white/[0.06] py-8 text-center text-[13px] text-white/50">No open positions.</p>}
        </div>
      </div>
      <p role="status" className="min-h-0 px-[16px] text-[11px] text-[#1CB75A] empty:hidden">
        {notice}
      </p>
    </Card>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const todayIso = () => new Date().toISOString().slice(0, 10);

function Calendar({ pnlByDay = calendarPnl, start = CALENDAR_START, today = CALENDAR_TODAY, basis }: { pnlByDay?: Record<string, number>; start?: { year: number; month: number }; today?: string; basis?: string }) {
  const [{ year, month }, setYm] = useState(start);
  const shift = (delta: number) => setYm(({ year: y, month: m }) => ({ year: y + Math.floor((m + delta) / 12), month: (m + delta + 12) % 12 }));

  // Monday-first weeks: leading blanks, then the month's days, padded to whole weeks.
  const weeks = useMemo(() => {
    const first = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
    while (cells.length % 7) cells.push(null);
    return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  }, [year, month]);

  const monthLabel = new Date(Date.UTC(year, month, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const fmt = (n: number) => `${n < 0 ? "-" : "+"}$${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

  return (
    <Card
      title="Calendar"
      subtitle={basis}
      action={
        <div className="flex items-center gap-[12px]">
          <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="flex h-[34px] w-[34px] items-center justify-center bg-white/[0.06] text-white/60 hover:bg-white/10 hover:text-white">
            <ChevronLeft aria-hidden className="h-[16px] w-[16px]" />
          </button>
          <span aria-live="polite" className="min-w-[110px] text-center text-[14px] text-white/70">
            {monthLabel}
          </span>
          <button type="button" aria-label="Next month" onClick={() => shift(1)} className="flex h-[34px] w-[34px] items-center justify-center bg-white/[0.06] text-white/60 hover:bg-white/10 hover:text-white">
            <ChevronRight aria-hidden className="h-[16px] w-[16px]" />
          </button>
        </div>
      }
      bodyClassName="px-[16px] pb-[20px] pt-[24px]"
    >
      <div className="overflow-x-auto">
        {/* Figma: 8px gap between every day/week box (inline style: Tailwind has no two-value border-spacing utility). */}
        <table className="w-full min-w-[640px] table-fixed border-separate text-left" style={{ borderSpacing: "8px 8px" }}>
          <caption className="sr-only">Daily PnL for {monthLabel}</caption>
          <thead>
            <tr>
              {WEEKDAYS.map((d) => (
                <th key={d} className="pb-[4px] text-center text-[11px] font-normal uppercase text-white/40">
                  {d}
                </th>
              ))}
              <th className="w-[26%] pb-[4px] text-center text-[11px] font-normal uppercase text-white/40">Week</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, w) => {
              const total = week.reduce<number>((s, d) => s + (d ? pnlByDay[iso(year, month, d)] ?? 0 : 0), 0);
              const traded = week.some((d) => d && pnlByDay[iso(year, month, d)] !== undefined);
              return (
                <tr key={w}>
                  {week.map((d, i) => {
                    if (!d) return <td key={i} />;
                    const key = iso(year, month, d);
                    const pnl = pnlByDay[key];
                    return (
                      <td
                        key={i}
                        className={cn(
                          "h-[64px] border-[0.7px] p-[6px] align-top",
                          // Translucent fills so the page background shows through (was solid).
                          pnl === undefined ? "border-white/[0.06] bg-white/[0.02]" : pnl >= 0 ? "border-[#1CB75A]/20 bg-[#1CB75A]/[0.22]" : "border-[#E14040]/25 bg-[#E14040]/[0.22]",
                          key === today && "border-gold-accent/60",
                        )}
                      >
                        <span className="block text-[10px] leading-none text-white/60">{String(d).padStart(2, "0")}</span>
                        {pnl !== undefined && <span className={cn("mt-[16px] block text-[11px] leading-none", pnl >= 0 ? "text-[#1CB75A]" : "text-[#E14040]")}>{fmt(pnl)}</span>}
                      </td>
                    );
                  })}
                  <td className="h-[64px] border-[0.7px] border-gold-accent/20 bg-gold-accent/[0.08] p-[6px] align-top">
                    <span className="block text-[10px] leading-none text-[#C9B27A]">Week {w + 1}</span>
                    {traded && <span className={cn("mt-[16px] block text-[11px] leading-none", total >= 0 ? "text-[#1CB75A]" : "text-[#E14040]")}>{fmt(total)}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function MarketMix({ rows = marketMix, note }: { rows?: { market: string; trades: number; pnl: number }[]; note?: string }) {
  return (
    <Card title="Market mix" subtitle={note ?? `${rows.length} markets traded`} bodyClassName="border-t-[0.7px] border-white/[0.06]">
      <ul>
        {rows.map((m) => (
          <li key={m.market} className="flex h-[61px] items-center justify-between border-b-[0.7px] border-white/[0.06] px-[16px] last:border-b-0">
            <span className="flex items-center gap-[7px]">
              <MarketIcon market={m.market} />
              <span>
                <span className="block text-[14px] leading-[1.3] text-white">{m.market}</span>
                <span className="block text-[11px] leading-[1.3] text-white/50">
                  {m.trades} closed trade{m.trades === 1 ? "" : "s"}
                </span>
              </span>
            </span>
            <span className={cn("text-[14px]", m.pnl >= 0 ? "text-[#1CB75A]" : "text-[#E14040]")}>{usd(m.pnl, true)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function EquityTab({ accountName, live }: { accountName: string; live?: LiveAccountData | null }) {
  if (!live) {
    return (
      <div className="flex flex-col gap-[16px]">
        <StatTiles items={equityStats} />
        <div className="grid gap-[16px] xl:grid-cols-[minmax(0,607fr)_minmax(0,487fr)]">
          <BalanceChart />
          <RiskRules accountName={accountName} />
        </div>
        <LivePositions />
        <Calendar />
        <MarketMix />
      </div>
    );
  }

  const { overview, risk, perf, history } = live;
  const start = num(live.meta.startingBalance);
  const equity = overview ? num(overview.equity) : num(risk?.equity, start);
  const totals = history?.totals;
  const tradingNet = totals ? num(totals.netTradingResult) : num(perf?.netRealizedPnl);
  const stats = [
    { label: "Equity", value: usd(equity), sub: "Includes open P&L" },
    {
      label: "Net Trading Result",
      value: usd(tradingNet, true),
      sub: totals ? `Fees included · funding ${usd(num(totals.funding), true)} separate` : `${perf?.closes ?? 0} closed trades`,
      tone: tradingNet < 0 ? ("red" as const) : undefined,
    },
    { label: "Hit Rate", value: perf?.winRatePct ? `${perf.winRatePct}%` : "—", sub: `${perf?.wins ?? 0} won · ${perf?.losses ?? 0} lost` },
    { label: "Profit Factor", value: perf?.profitFactor ?? "—", sub: "Gross profit ÷ gross loss" },
  ];
  const now = new Date();
  const mix = marketStats(history?.trades ?? []).map((m) => ({ market: m.market, trades: m.trades, pnl: m.net }));

  return (
    <div className="flex flex-col gap-[16px]">
      <StatTiles items={stats} />
      <div className="grid gap-[16px] xl:grid-cols-[minmax(0,607fr)_minmax(0,487fr)]">
        <BalanceChart series={realizedBalanceSeries(history, start)} state={history ? "ready" : "loading"} />
        <RiskRules accountName={accountName} risk={risk} equity={overview ? equity : null} />
      </div>
      <LivePositions rows={toLivePositions(overview?.positions ?? [])} unrealizedPnl={num(overview?.unrealizedPnl)} />
      <Calendar
        // New mount per account: the demo month (rendered before the data loads) and another account's month never carry over
        key={live.meta.id}
        pnlByDay={dailyPnlMap(perf)}
        start={{ year: now.getUTCFullYear(), month: now.getUTCMonth() }}
        today={todayIso()}
        basis="Net trading result per UTC day (realized P&L minus all fees; funding not included)"
      />
      <MarketMix rows={mix} note={`${mix.length} market${mix.length === 1 ? "" : "s"} · net after entry + exit fees and funding, all closed trades`} />
    </div>
  );
}
