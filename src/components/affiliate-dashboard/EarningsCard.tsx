"use client";

import { useMemo, useRef, useState, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { errorText } from "@/components/terminal/tradingApi";
import { EARNING_RANGES, type EarningRange } from "./data";
import { shortDay, usd, useEarnings, type RangeKey } from "./affiliateApi";
import { Panel, PanelTitle, tabChip } from "./Panel";

// Plot geometry from Figma: 542×184 plot, bars up to 32px. The $ scale grows with the data ($40 minimum, as in Figma).
const W = 542;
const H = 184;
const BAR_W = 10.7;
const BAR_MAX_H = 32;

const SERIES = {
  earnings: { label: "Earnings", color: "#99804A", chip: "border-gold-accent bg-gold-accent/[0.12]" },
  recurring: { label: "Recurring", color: "#1839DC", chip: "border-[#1839dc] bg-[#1839dc]/[0.12]" },
  signups: { label: "Signups", color: "#47A847", chip: "border-[#47a847] bg-[#47a847]/[0.12]" },
} as const;
type SeriesKey = keyof typeof SERIES;

/** Top of the $ axis: 40, or the next multiple of 4 × a round step above the largest value. */
const yMaxOf = (max: number) => {
  if (max <= 40) return 40;
  const step = 10 ** Math.floor(Math.log10(max / 4));
  return Math.ceil(max / (4 * step)) * 4 * step;
};

const yOf = (v: number, max: number) => H - (v / max) * H;

/** Smooth path through points (Catmull-Rom → cubic Bézier). */
function smoothPath(pts: [number, number][]) {
  return pts.reduce((d, p, i, a) => {
    if (i === 0) return `M${p[0]},${p[1]}`;
    const p0 = a[i - 2] ?? a[i - 1];
    const p1 = a[i - 1];
    const p2 = p;
    const p3 = a[i + 1] ?? p;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    return `${d} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }, "");
}

export function EarningsCard() {
  const [range, setRange] = useState<EarningRange>("30d");
  const [visible, setVisible] = useState<Record<SeriesKey, boolean>>({ earnings: true, recurring: true, signups: true });
  // Tooltip, crosshair and markers only show while the pointer is over the plot.
  const [active, setActive] = useState(0);
  const [hovering, setHovering] = useState(false);
  const plotRef = useRef<HTMLDivElement>(null);

  const query = useEarnings(range.toLowerCase() as RangeKey);
  const data = useMemo(
    () =>
      (query.data?.series ?? []).map((d) => ({ date: shortDay(d.date), earnings: Number(d.earnings), recurring: Number(d.recurring), signups: d.signups })),
    [query.data],
  );
  const sum = query.data?.summary;
  const summary = [
    { label: "Total Referrals", value: sum ? String(sum.totalReferrals) : "—" },
    { label: "Daily average", value: sum ? usd(sum.dailyAverage) : "—" },
    { label: "Best day", value: sum?.bestDay ? usd(sum.bestDay.amount) : "—", sub: sum?.bestDay ? shortDay(sum.bestDay.date) : undefined },
    {
      label: "vs previous",
      value: sum?.vsPrevious == null ? "—" : `${sum.vsPrevious > 0 ? "+" : ""}${sum.vsPrevious}%`,
      sub: "same length period",
      positive: (sum?.vsPrevious ?? 0) > 0,
    },
  ];
  const yMax = yMaxOf(Math.max(0, ...data.map((d) => Math.max(d.earnings, d.recurring))));
  const yTicks = [1, 0.75, 0.5, 0.25, 0].map((f) => yMax * f);
  const y = (v: number) => yOf(v, yMax);
  const step = W / Math.max(1, data.length - 1);
  const maxSignups = Math.max(1, ...data.map((d) => d.signups));
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));

  const { earningsLine, earningsArea, recurringLine } = useMemo(() => {
    const e = data.map((d, i) => [i * step, yOf(d.earnings, yMax)] as [number, number]);
    const r = data.map((d, i) => [i * step, yOf(d.recurring, yMax)] as [number, number]);
    const line = e.map(([px, py], i) => `${i ? "L" : "M"}${px},${py}`).join(" ");
    return {
      earningsLine: line,
      earningsArea: `${line} L${W},${H} L0,${H} Z`,
      recurringLine: smoothPath(r),
    };
  }, [data, step, yMax]);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1);
    setActive(Math.round(ratio * (data.length - 1)));
    setHovering(true);
  };
  const hide = () => setHovering(false);
  // Touch: show while the finger is down; mouse: hide only when it leaves the plot.
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") hide();
  };

  const point = data[Math.min(active, data.length - 1)] ?? { date: "", earnings: 0, recurring: 0, signups: 0 };
  const pct = data.length > 1 ? (Math.min(active, data.length - 1) / (data.length - 1)) * 100 : 0;

  return (
    <Panel className="px-[16px] pb-[16px] pt-[16.7px] xl:min-h-[510px]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PanelTitle>Earnings</PanelTitle>
        <div role="tablist" aria-label="Range" className="mt-[1.3px] flex gap-[9px]">
          {EARNING_RANGES.map((r) => (
            <button
              key={r}
              role="tab"
              type="button"
              aria-selected={range === r}
              onClick={() => setRange(r)}
              className={tabChip(range === r)}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Summary strip */}
      <dl className="mt-[18px] grid grid-cols-2 gap-y-4 border-b-2 border-white/[0.06] bg-white/[0.03] px-[17px] py-[15px] backdrop-blur-[5px] sm:min-h-[96px] sm:grid-cols-[158fr_155fr_130fr_115fr] sm:gap-y-0">
        {summary.map((s) => (
          <div key={s.label} className="leading-[1.3]">
            <dt className="text-[12px] text-white/50">{s.label}</dt>
            <dd className={cn("mt-[2px] text-[24px] tracking-[-0.48px]", s.positive ? "text-[#47a847]" : "text-white")}>{s.value}</dd>
            {s.sub && <dd className="mt-[2px] text-[12px] text-white/50">{s.sub}</dd>}
          </div>
        ))}
      </dl>

      {/* Series toggles */}
      <div className="mt-[18px] flex flex-wrap gap-[12px]">
        {(Object.keys(SERIES) as SeriesKey[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={visible[k]}
            onClick={() => setVisible((v) => ({ ...v, [k]: !v[k] }))}
            className={cn(
              "flex h-[28px] items-center gap-[5px] border-l px-[10px] text-[12px] leading-normal text-white/50 transition-opacity",
              SERIES[k].chip,
              !visible[k] && "opacity-40",
            )}
          >
            <span aria-hidden className="h-[5px] w-[5px] rounded-full" style={{ background: SERIES[k].color }} />
            {SERIES[k].label}
          </button>
        ))}
      </div>

      {/* Chart */}
      <div className="relative mt-[58px] h-[227px]">
        {yTicks.map((t, i) => (
          <span key={i} className="absolute left-0 text-[12px] leading-[1.3] text-white/30" style={{ top: i * 46 }}>
            ${Math.round(t)}
          </span>
        ))}
        {query.error && (
          <p role="alert" className="absolute inset-x-0 top-[80px] text-center text-[13px] text-red-400">
            {errorText(query.error)}
          </p>
        )}

        <div
          ref={plotRef}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerUp={onUp}
          onPointerCancel={hide}
          onPointerLeave={hide}
          className="absolute left-[33px] right-0 top-[9px] h-[184px] touch-none"
          aria-label="Earnings chart"
          role="img"
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            <defs>
              <linearGradient id="earn-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#99804A" stopOpacity="0.5" />
                <stop offset="0.5" stopColor="#99804A" stopOpacity="0" />
              </linearGradient>
            </defs>
            {yTicks.map((t) => (
              <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} stroke="white" strokeOpacity="0.1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            ))}
            {visible.earnings && (
              <>
                <path d={earningsArea} fill="url(#earn-fill)" />
                <path d={earningsLine} fill="none" stroke={SERIES.earnings.color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </>
            )}
            {visible.recurring && (
              <path d={recurringLine} fill="none" stroke={SERIES.recurring.color} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            )}
            {visible.signups &&
              data.map((d, i) => {
                const h = (d.signups / maxSignups) * BAR_MAX_H;
                const x = Math.min(Math.max(i * step - BAR_W / 2, 0), W - BAR_W);
                return <rect key={d.date} x={x} y={H - 1 - h} width={BAR_W} height={h} fill={SERIES.signups.color} />;
              })}
          </svg>

          {/* Hover layer: crosshair + markers + tooltip, faded in only while hovering */}
          <div
            aria-hidden={!hovering}
            className={cn(
              "pointer-events-none absolute inset-0 transition-opacity duration-150 motion-reduce:transition-none",
              hovering ? "opacity-100" : "opacity-0",
            )}
          >
          <div className="pointer-events-none absolute bottom-[1px] top-[-35px] w-px -translate-x-1/2 bg-white/30" style={{ left: `${pct}%` }} />
          {visible.earnings && <Marker color={SERIES.earnings.color} left={pct} top={y(point.earnings)} />}
          {visible.recurring && <Marker color={SERIES.recurring.color} left={pct} top={y(point.recurring)} />}

          <div
            className="pointer-events-none absolute top-[-49px] w-[141px] -translate-x-1/2 border-[0.7px] border-white/[0.13] bg-ink px-[12.3px] pb-[8px] pt-[8.3px] backdrop-blur-[5px]"
            style={{ left: `clamp(70px, ${pct}%, calc(100% - 70px))` }}
          >
            <p className="text-[10px] leading-normal text-white">{point.date}</p>
            <ul className="mt-[3px] space-y-[3px] text-[12px] leading-normal">
              {(Object.keys(SERIES) as SeriesKey[]).map((k) => (
                <li key={k} className="flex items-center gap-[5px]">
                  <span aria-hidden className="h-[8px] w-[8px] rounded-full" style={{ background: SERIES[k].color }} />
                  <span className="text-white/50">{SERIES[k].label}</span>
                  <span className="ml-auto text-white">{k === "signups" ? point[k] : `$${Math.round(point[k])}`}</span>
                </li>
              ))}
            </ul>
          </div>
          </div>
        </div>

        {data.map((d, i) =>
          i % labelEvery === 0 ? (
            <span
              key={d.date}
              className="absolute top-[211px] -translate-x-1/2 whitespace-nowrap text-[12px] leading-[1.3] text-white/30"
              style={{ left: `calc(33px + (100% - 33px) * ${i / (data.length - 1)})` }}
            >
              {d.date}
            </span>
          ) : null,
        )}
      </div>
    </Panel>
  );
}

function Marker({ color, left, top }: { color: string; left: number; top: number }) {
  return (
    <span
      className="pointer-events-none absolute flex h-[10.9px] w-[10.9px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white"
      style={{ left: `${left}%`, top: `${(top / H) * 100}%` }}
    >
      <span className="h-[7.1px] w-[7.1px] rounded-full" style={{ background: color }} />
    </span>
  );
}
