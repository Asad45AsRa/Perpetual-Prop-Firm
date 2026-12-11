"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { GLOW_IN_HERO, SEAM_GAP } from "@/config/glowSeam";
import { RightGlow } from "../../components/sections/RightGlow";
import { LeftGlow } from "../../components/sections/LeftGlow"
import { durationParts, statText, usePublicStats } from "@/lib/publicStats";

/* ---------- Funding diagram data ---------- */
// Diagram canvas: 1060 x 360 (sab positions isi ke hisaab se hain)
const CARDS = [
  { icon: "Exp1", value: "—", label: "Max total funding", left: 0, top: 241 },
  { icon: "Exp2", value: "—", label: "Profit split", left: 243, top: 280 },
  { icon: "Exp3", value: "—", label: "Active traders", left: 623, top: 280 },
  { icon: "Exp4", value: "—", label: "Payout settle", left: 867, top: 241 },
];

// Ring center (530, 78), radius 78
const LINES = [
  {
    d: "M 501.8 146.3 C 488.6 199 403.9 188.2 372.9 191 C 355 190.9 244 190.9 226.1 191.8 C 196.7 193.1 108.3 191 97.5 241",
    g: { x1: 500, y1: 0, x2: 97.5, y2: 0 },
    pulse: "#E8D39A",
  },
  {
    d: "M 525.6 151.9 C 513.3 198.6 475.3 214.6 430.9 217.9 C 393.7 219.3 337.2 227.3 340.5 280",
    g: { x1: 0, y1: 152, x2: 0, y2: 280 },
    pulse: "#FFFFFF",
  },
  {
    d: "M 533.3 151.9 C 545.5 198.7 583.5 214.6 627.9 217.9 C 669.1 220.6 715.5 224.6 720.5 280",
    g: { x1: 0, y1: 152, x2: 0, y2: 280 },
    pulse: "#FFFFFF",
  },
  {
    d: "M 556.9 146.3 C 570 199 654.8 188.2 685.8 191 C 703.7 190.9 814.7 190.9 832.6 191.8 C 863.8 193.2 949.3 191 961.5 241",
    g: { x1: 559, y1: 0, x2: 961.5, y2: 0 },
    pulse: "#E8D39A",
  },
];

const u = (n: number) => `calc(${n} * var(--u))`;

function useInView<T extends Element>(threshold = 0.35) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}

function StatCard({ icon, value, label }: (typeof CARDS)[number]) {
  return (
    <div
      className="flex h-full w-full items-center border-b border-[#99804A] bg-white/[0.05] text-left"
      style={{ gap: u(10), paddingLeft: u(18), paddingRight: u(18) }}
    >
      {/* PNG mein box + coin dono hain, isliye koi extra wrapper nahi */}
      <Image
        src={`/images/explore/box/${icon}.png`}
        alt=""
        width={84}
        height={84}
        unoptimized
        className="shrink-0 select-none"
        style={{ width: u(42), height: u(42) }}
      />
      <div className="whitespace-nowrap" style={{ paddingBottom: u(3) }}>
        <div className="font-normal text-white" style={{ fontSize: u(24), lineHeight: 0.86 }}>
          {value}
        </div>
        <div className="text-muted" style={{ marginTop: u(12), fontSize: u(14), lineHeight: 0.86 }}>
          {label}
        </div>
      </div>
    </div>
  );
}
/* ---------- Markets carousel data ---------- */
const SLIDES = [
  { src: "/images/explore/box2/box1.png", alt: "Gold Commodities" },
  { src: "/images/explore/box2/box2.png", alt: "BTC Crypto" },
  { src: "/images/explore/box2/box3.png", alt: "NVDA Stocks" },
];

const TAGS = ["Crypto", "Commodities", "Indices", "FX", "Stocks"];

// Figma canvas: 680 x 300 (bara = 305, chhota = 158)
const CW = 680;
const CH = 300;

function slideStyle(offset: number, n: number): React.CSSProperties {
  const isCenter = offset === 0;
  const isRight = offset === 1;
  const isLeft = offset === n - 1;
  const visible = isCenter || isRight || isLeft;

  const size = isCenter ? 285 : 148;
  const left = isCenter ? 197.5 : isLeft ? 19.5 : 512.5;
  const top = isCenter ? 7.5 : 76;

  return {
    left: `${(left / CW) * 100}%`,
    top: `${(top / CH) * 100}%`,
    width: `${(size / CW) * 100}%`,
    opacity: visible ? (isCenter ? 1 : 0.9) : 0,
    zIndex: isCenter ? 10 : 1,
    pointerEvents: "none",
  };
}

/* ---------- Payouts table data ---------- */
// 6 addresses, 5 rows dikhti hain (beech wali active). Har PAYOUT_INTERVAL ms baad rotate.
const PAYOUT_INTERVAL = 10000; // 10 seconds
const ROW_H = 41;
const VISIBLE_ROWS = 5;
const ACTIVE_SLOT = 2;
// slot 0..4 ke liye: bahar ki rows narrow, beech wali sabse wide
const SLOT_INSET = [34, 17, 0, 17, 34];
const SLOT_OPACITY = [0.18, 1, 1, 1, 0.18];
const SLOT_H = [35, 36, 41, 36, 35];
const SLOT_TOP = [0, 35, 71, 112, 148];
const TABLE_H = 183;

const usd0 = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

export function ExplorePage() {
  // BTC beech mein se start hota hai
  const [active, setActive] = useState(1);
  const n = SLIDES.length;

  const [diagramRef, seen] = useInView<HTMLDivElement>();

  // Payouts rotation: tick badhta hai, settled = exit animation poora hone ka flag
  const [tick, setTick] = useState(0);
  const [settled, setSettled] = useState(true);
  // Live figures (GET /stats): programme facts, active traders, the latest paid payouts and the average payout time
  const stats = usePublicStats().data;
  const cardValue: Record<string, string | undefined> = stats
    ? {
        Exp1: usd0(stats.maxTotalFundingUsd),
        Exp2: `${stats.profitSplitPct}%`,
        Exp3: stats.activeTraders.toLocaleString("en-US"),
        Exp4: `${stats.payoutCooldownHours} Hours`,
      }
    : {};
  const cards = CARDS.map((c) => ({ ...c, value: cardValue[c.icon] ?? c.value }));
  const payouts = stats?.recentPayouts.length
    ? stats.recentPayouts.map((r) => ({ address: r.wallet, amount: `+${usd0(r.amountUsd)}` }))
    : [{ address: stats ? "No payouts yet" : "Loading payouts…", amount: "" }];
  const pn = payouts.length;
  const PILLS = ["24/7 withdrawals", ...(stats?.avgPayoutSeconds != null ? [`Avg payout time ${statText(durationParts(stats.avgPayoutSeconds))}`] : [])];

  const MARKETS = [
    { file: "DOGE1", name: "DOGE" }, { file: "LINK1", name: "LINK" }, { file: "BNB1", name: "BNB" },
    { file: "STRK1", name: "STRK" }, { file: "BTC", name: "BTC" }, { file: "ETH", name: "ETH" },
    { file: "HYPE1", name: "HYPE" }, { file: "Layer3", name: "Layer3" }, { file: "S&P", name: "S&P 500" },
    { file: "EUR", name: "EUR" }, { file: "Oil", name: "Oil" }, { file: "avalanche", name: "AVAX" },
    { file: "Solana", name: "SOL" }, { file: "tsla1", name: "TSLA" }, { file: "copper1", name: "Copper" },
    { file: "MU", name: "MU" }, { file: "Nividia", name: "NVDA" }, { file: "100", name: "100" },
  ];

  useEffect(() => {
    return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const id = setInterval(() => setActive((a) => (a + 1) % n), 3000);
    return () => clearInterval(id);
  }, [n]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const id = setInterval(() => {
      setTick((k) => k + 1);
      setSettled(false);
      if (t) clearTimeout(t);
      t = setTimeout(() => setSettled(true), 900);
    }, PAYOUT_INTERVAL);
    return () => {
      clearInterval(id);
      if (t) clearTimeout(t);
    };
  }, []);

  return (
    <main className="min-h-screen font-sans text-foreground mt-5">
      {/* Figma frame: 1440px centered, 80px side padding (px-6 mobile / lg:px-20) */}
      <section className="relative isolate mx-auto flex w-full max-w-none flex-col items-center px-6 py-20 max-md:pb-0 text-center lg:px-20">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-x-clip">
          <RightGlow
            width={760}
            trim={0}
            height={790}
            right={-450}
            className="top-[320px]"
            opacity={0.3}
          />
        </div>
        {/* ===== Funding diagram ===== */}
        <div className="flex w-full flex-col items-center max-md:pt-16">
          <h2 className="max-w-[650px] text-[40px] font-normal leading-[0.94] tracking-[-0.05em] text-white md:text-[44px] lg:text-[56px]">
            Built For The Next Generation Of Perp Traders
          </h2>
          <p className="mt-5 max-w-[520px] text-[15px] leading-[21px] text-muted/90">
            Trade perpetual markets on-chain with transparent rules, reliable
            data, and the tools to track your performance from start to finish.
          </p>

          {/* ---- Desktop / tablet: Figma diagram ---- */}
          <div
            ref={diagramRef}
            data-on={seen}
            className="diagram relative mt-8 aspect-[1060/360] w-full max-w-[1060px] [container-type:inline-size] max-md:hidden md:block"
            style={{ "--u": "calc(100cqw / 1060)" } as React.CSSProperties}
          >
            <style>{`
      .wire-draw { stroke-dasharray: 1; stroke-dashoffset: 1; }
.diagram[data-on="true"] .wire-draw { animation: wire-loop 1.2s ease-in-out forwards; }
@keyframes wire-loop {
  0%   { stroke-dashoffset: 1; }
  100% { stroke-dashoffset: 0; }
}
    `}</style>

            <svg viewBox="0 0 1060 360" className="absolute inset-0 h-full w-full overflow-visible" fill="none" aria-hidden>
              <defs>
                {LINES.map((l, i) => (
                  <linearGradient key={i} id={`wire-g-${i}`} gradientUnits="userSpaceOnUse" {...l.g}>
                    <stop offset="0" stopColor="#FFFFFF" />
                    <stop offset="1" stopColor="#99804A" />
                  </linearGradient>
                ))}
              </defs>
              {LINES.map((l, i) => (
                <path
                  key={i}
                  d={l.d}
                  pathLength={1}
                  className="wire-draw"
                  stroke={`url(#wire-g-${i})`}
                  strokeWidth="1"
                />
              ))}
            </svg>

            {/* Ring: wires iske neeche se nikalti hain */}
            <div
              className="absolute z-[2]"
              style={{ left: "calc(529.5 / 1060 * 100%)", top: 0, width: "15.9%", transform: "translateX(-50%)" }}
            >
              <Image
                src="/images/explore/box/ringlogo.png"
                alt="Logo"
                width={156}
                height={156}
                priority
                className="h-auto w-full"
              />
            </div>

            {/* 4 cards: wire pahunchne par fade-in */}
            {cards.map((c, i) => (
              <div
                key={c.icon}
                className="absolute z-[1] transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none"
                style={{
                  left: `${(c.left / 1060) * 100}%`,
                  top: `${(c.top / 360) * 100}%`,
                  width: `${(195 / 1060) * 100}%`,
                  height: `${(80 / 360) * 100}%`,
                  opacity: seen ? 1 : 0,
                  transform: seen ? "none" : "translateY(8px)",
                  transitionDelay: `${1.0 + i * 0.12}s`,
                }}
              >
                <StatCard {...c} />
              </div>
            ))}
          </div>

          {/* ---- Mobile: wires ki jagah simple stack (layout na toote) ---- */}
          <div
            className="mt-8 flex w-full flex-col items-center md:hidden"
            style={{ "--u": "1px" } as React.CSSProperties}
          >
            <div className="w-full max-w-[440px]">
              <Image
                src="/images/explore/wireswith.png"
                alt="Logo"
                width={1077}
                height={580}
                unoptimized
                priority
                className="pointer-events-none mx-auto h-[195px] w-[195px] select-none"
              />
            </div>
            <div className="-mt-px grid w-full max-w-[440px] grid-cols-1 gap-2 sm:grid-cols-2">
              {cards.map((c) => (
                <div key={c.icon} className="h-[80px]">
                  <StatCard {...c} />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ===== Trade On Perpetual Markets ===== */}
        <div className="mt-48 max-md:mt-36 flex w-full flex-col gap-12 text-left lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          {/* Left: content */}
          <div className="w-full max-w-[470px] md:max-lg:max-w-none">
            <h2 className="text-[40px] font-normal leading-[1.05] tracking-[-0.03em] text-white md:text-[44px] lg:text-[56px]">
              Trade On Perpetual Markets, 24/7
            </h2>
            <p className="mt-6 max-w-[430px] text-[16px] leading-relaxed text-muted/90">
              A powerful trading terminal with built-in analytics and risk
              tools. Trade crypto, equities, and commodities around the clock,
              with liquidity powered by Hyperliquid.
            </p>

            <div className="mt-8 flex max-w-[430px] flex-wrap gap-3 md:max-lg:max-w-none">
              {TAGS.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-[6.9px] border-[0.64px] border-white/20 bg-white/[0.06] px-[28.5px] py-[13.5px] font-sans text-[14px] font-normal leading-none text-white/80 backdrop-blur-[14px]"
                >
                  {t}
                </span>
              ))}
            </div>


          </div>

          {/* Right: rotating boxes */}
          <div className="w-full max-w-[620px] md:max-lg:max-w-none">
            <div className="border border-white/10 bg-white/[0.02] p-4 sm:p-6 md:p-8">
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[15px] leading-none text-white sm:text-[14px]">Choose Your Market</div>
                  <div className="mt-2 text-[12px] leading-none text-muted/60">Pick any asset or pair to trade.</div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 max-md:hidden">
                  <a
                    href="#"
                    className="text-[11px] text-white/50 underline underline-offset-4 transition-colors hover:text-white sm:text-[12px]"
                  >
                    Browse All Markets
                  </a>
                  <span aria-hidden className="text-[11px] text-white/50 sm:text-[12px]">↗</span>
                </div>
              </div>

              {/* 6 x 3 grid */}
             <div className="mt-5 grid grid-cols-6 gap-1.5 sm:mt-8 sm:gap-3 md:max-lg:grid-cols-9">
                {MARKETS.map((m) => (
                  <div
                    key={m.file}
                    className="group flex aspect-square items-center justify-center border border-transparent bg-white/[0.06] transition-colors "
                  >
                    <Image
                      src={`/images/explore/box2/${encodeURIComponent(m.file)}.svg`}
                      alt={m.name}
                      width={44}
                      height={44}
                      unoptimized
                      className="h-[54%] w-[54%] select-none object-contain "
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Mobile only: box ke bahar, bottom mein */}
            <div className="mt-4 flex items-center justify-start gap-1.5 md:hidden">
              <a
                href="#"
                className="text-[12px] text-white/50 underline underline-offset-4 transition-colors hover:text-white"
              >
                Browse All Markets
              </a>
              <span aria-hidden className="text-[12px] text-white/50">↗</span>
            </div>
          </div>
        </div>

        {/* ===== Payouts section ===== */}
        <div className="relative mt-24 max-md:mt-36 flex w-full flex-col-reverse gap-12 text-left lg:mt-[200px] lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          {/* Left glow: section ke padding se bahar nikal kar screen ke left edge par */}
          <div aria-hidden className="pointer-events-none absolute -left-6 top-1/2 -z-10 lg:-left-20">
            <LeftGlow
              width={830}
              height={760}
              trim={60}
              opacity={0.28}
              className="left-[-420px] top-[-420px]"
            />
          </div>
          {/* Left: payouts table */}
          <div className="w-full max-w-[455px] md:max-lg:max-w-none lg:w-[clamp(340px,calc(34.8vw_+_3.6px),455px)] lg:shrink-0">
            {/* Legend: Figma mein table ke upar center */}
            <div className="mb-3 flex items-center justify-center gap-6 text-[11px] text-muted/70">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-green-500 shadow-[0_0_4px_1px_rgba(34,197,94,0.55)]" />
                Live Payouts
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#99804A] shadow-[0_0_3px_1px_rgba(153,128,74,0.45)]" />
                Perpetual Funding
              </span>
            </div>

            {/* Rotating rows: har row absolute hai, slot ke hisaab se move hoti hai */}
            <div className="relative w-full" style={{ height: TABLE_H }}>
              <div
                className="absolute border border-white/10 bg-white/[0.02]"
                style={{
                  left: 34,
                  right: 34,
                  top: 0,
                  height: TABLE_H,
                  clipPath: `polygon(0 0, 100% 0, 100% ${SLOT_TOP[1]}px, 0 ${SLOT_TOP[1]}px, 0 ${SLOT_TOP[1] + SLOT_H[1] + SLOT_H[2] + SLOT_H[3]}px, 100% ${SLOT_TOP[1] + SLOT_H[1] + SLOT_H[2] + SLOT_H[3]}px, 100% 100%, 0 100%)`,
                }}
              />
              <div
                className="absolute border border-white/10 bg-white/[0.03]"
                style={{ left: 17, right: 17, top: SLOT_TOP[1], height: SLOT_H[1] + SLOT_H[2] + SLOT_H[3] }}
              />

              {payouts.map((p, i) => {
                // A single row (no payouts yet) stays in the active slot
                const rel = pn === 1 ? ACTIVE_SLOT : (((i - tick) % pn) + pn) % pn;
                const slot = rel === pn - 1 ? (settled ? pn - 1 : -1) : rel;
                const inView = slot >= 0 && slot < VISIBLE_ROWS;
                const inset = inView ? SLOT_INSET[slot] : 34;
                const opacity = inView ? SLOT_OPACITY[slot] : 0;
                const h = inView ? SLOT_H[slot] : SLOT_H[0];
                const top = slot < 0 ? -SLOT_H[0] : inView ? SLOT_TOP[slot] : TABLE_H;
                const isActive = slot === ACTIVE_SLOT;

                return (
                  <div
                    key={`${p.address}-${i}`}
                    className="absolute text-sm transition-[top,height,left,right,opacity] duration-700 ease-in-out motion-reduce:transition-none"
                    style={{ left: inset, right: inset, top, height: h, opacity }}
                  >
                    {/* active gold bg */}
                    <div
                      className={`absolute inset-0 bg-gradient-to-r from-[#99804A] to-white transition-opacity duration-700 ${isActive ? "opacity-100" : "opacity-0"}`}
                    />
                    <div className="relative flex h-full items-center justify-between gap-4 px-3 md:gap-0 md:px-[41px]">
                      <span className={`transition-colors duration-700 ${isActive ? "text-black" : "text-white/60"}`}>
                        {p.address}
                      </span>
                      <span className={`transition-colors duration-700 ${isActive ? "text-green-500" : "text-green-500"}`}>
                        {p.amount}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: content */}
          <div className="w-full lg:min-w-0 lg:max-w-[650px] lg:flex-1">
            <h2 className="text-[40px] font-normal leading-[1] tracking-[-0.03em] text-white md:text-[44px] lg:text-[length:clamp(36px,calc(6.23vw_-_27.8px),53px)]">
              Get Paid On-Chain In Seconds, Without Waiting For Approval
            </h2>
            <p className="mt-4 max-w-[540px] text-[16px] leading-relaxed text-muted/80">
              Trade, hit your targets, and get rewarded. Smart contracts handle
              the payouts, delivering a faster, transparent experience with no
              manual approvals.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              {PILLS.map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-[6.9px] border-[0.64px] border-white/20 bg-white/[0.06] px-[28.5px] py-[13.5px] text-[14px] font-[5px] leading-none text-white/70 backdrop-blur-[14px]"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}