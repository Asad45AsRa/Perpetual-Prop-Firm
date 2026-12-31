"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { errorText } from "@/components/terminal/tradingApi";
import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { getStoredReferralCode, storeReferralCode } from "../../lib/referral";
import { Dropdown } from "@/components/ui/Dropdown";
import {
  LuArrowUpRight,
  LuChevronsUpDown,
  LuCheck,
} from "react-icons/lu";
import { LeftGlow } from "../../components/sections/LeftGlow";

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

const CUSTOM_MULTIPLIER = 115;

// One product of GET /payments/products
type CatalogProduct = {
  key: string;
  name: string;
  multiplier: number | { min: number; max: number };
  baseMultiplier: number;
  maxFee: number | { min: number; max: number };
  rules: { profitTargetPct: number; dailyLossPct: number; maxDrawdownPct: number; profitSplitPct: number };
};

const PLANS = [
  {
    id: "elite",
    name: "Elite",
    label: "115×",
    multiplier: 115,
    challenge: true,
    rules: { profitTarget: "10%", maxLoss: "6%", dailyLoss: "3%", profitSplit: "80%" },
    tag: "Highest capital access",
    icon: "/images/checked/EliteDefaultIcon.svg",
    iconGolden: "/images/checked/EliteGoldenIcon.svg",
  },
  {
    id: "breeze",
    name: "Breeze",
    label: "75×",
    multiplier: 75,
    challenge: true,
    rules: { profitTarget: "8%", maxLoss: "7%", dailyLoss: "4%", profitSplit: "80%" }, // relaxed target, wider limits
    tag: "Trader favorite",
    icon: "/images/checked/BreezeDefaultIcon.svg",
    iconGolden: "/images/checked/BreezeGoldenIcon.svg",
  },
  {
    id: "instant",
    name: "Instant",
    label: "35×",
    multiplier: 35,
    challenge: false,
    rules: { profitTarget: "None", maxLoss: "6%", dailyLoss: "3%", profitSplit: "80%" }, // funded at once: no profit target
    tag: "Immediate funding",
    icon: "/images/checked/InstantDefaultIcon.svg", // file ka exact naam check karna
    iconGolden: "/images/checked/Instant Golden Icon.svg",
  },
  {
    id: "custom",
    name: "Capital Your Way",
    label: "35-215×",
    multiplier: CUSTOM_MULTIPLIER,
    challenge: true,
    rules: null,
    tag: "Custom power range",
    icon: "/images/checked/CapitalYouWayDefaultIcon.svg", // note: "YouWay" (r nahi hai, aapki file mein aise hi hai)
    iconGolden: "/images/checked/CapitalYourWayGoldenIcon.svg",
  },
] as const;

// Capital Your Way choices: target 8 / 10 / 12 %, daily loss 2-5 %, max loss 3-8 %, split 80 / 85 / 90 %
const PROFIT_TARGETS = ["8%", "10%", "12%"];
const DAILY_LOSS = ["2%", "3%", "4%", "5%"];
const DRAWDOWN = ["3%", "4%", "5%", "6%", "7%", "8%"];
const PROFIT_SPLITS = ["80%", "85%", "90%"];

const PRESETS = [25, 100, 500, 1000, 1500];

// Backend checkout product of each card (GET /payments/products)
const PRODUCT_KEY = { elite: "ELITE", breeze: "BREEZE", instant: "INSTANT", custom: "CUSTOM" } as const;
const MIN_AMOUNT = 25;
const MAX_AMOUNT = 1500;


const RULE_HASH = {
  elite: "#rule-3",   // Elite
  breeze: "#rule-4",  // Breeze (Flex)
  instant: "#rule-5", // Instant
  custom: "#rule-6",  // Capital Your Way (Build Your Own)
} as const;


/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const money = (n: number) =>
  `$${n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

// Cashed account balance / floors ko whole dollars mein dikhata hai
const moneyWhole = (n: number) =>
  `$${Math.round(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;


/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */

function SectionChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-[24px] items-center gap-2 text-[12px] leading-none text-white/50">
      <Image
        src="/images/explore/ringlogo.png"
        alt=""
        width={12}
        height={12}
        className="h-2.5 w-2.5 rounded-full"
      />
      {children}
    </span>
  );
}

function Panel({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("bg-white/[0.04]", className)}>
      {children}
    </div>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="block">
      <span className="mb-3 block text-[12px] leading-4 text-white/70">{label}</span>
      <Dropdown
        label={label}
        value={value}
        onChange={onChange}
        options={options.map((o) => ({ value: o, label: o }))}
        className="h-10 w-full"
        buttonClassName="bg-white/[0.06] px-3 text-[13px] font-medium focus-visible:ring-[#99804A]/60"
        chevronClassName="h-4 w-4 text-white/80"
      />
    </div>
  );
}

function TextField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      {/* Figma "Challenges" checkout: 11px muted label, 36px field */}
      <span className="mb-2.5 block text-[11px] leading-4 text-white/50">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full border-0 bg-white/[0.06] px-3 text-[12px] text-white outline-none placeholder:text-white/30 focus:ring-1 focus:ring-[#99804A]/60"
      />
    </label>
  );
}

/* Gold panel ka ek stat (label upar, value neeche, center aligned) */
const V =
  "after:absolute after:right-0 after:top-5 after:bottom-5 after:w-px after:bg-white/[0.07]";
const LV =
  "lg:after:absolute lg:after:right-0 lg:after:top-5 lg:after:bottom-5 lg:after:w-px lg:after:bg-white/[0.07]";
const H =
  "before:absolute before:bottom-0 before:left-5 before:right-5 before:h-px before:bg-white/[0.07] lg:before:hidden";

function Stat({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center gap-2.5 px-3 py-5 text-center",
        className,
      )}
    >
      <span className="text-[12px] leading-4 text-white/60">{label}</span>
      <span className="text-[18px] leading-6 text-[#B79F68] lg:text-[20px]">{value}</span>
    </div>
  );
}


/* Figma wala green circle-check (No KYC / trading capital) */
function CheckBadge() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <circle cx="6" cy="6" r="5.5" fill="rgba(34,197,94,0.15)" stroke="#22C55E" />
      <path
        d="M3.6 6.2l1.6 1.6 3.2-3.4"
        stroke="#22C55E"
        strokeWidth="1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Figma coin strip (BTC, ETH, SOL, USDT, USDC) — vector export, 99×24. */
function CoinStack({ small = false }: { small?: boolean }) {
  return (
    <Image
      src="/images/checked/crypto-logos.svg"
      alt="Accepted: Bitcoin, Ethereum, Solana, Tether, USD Coin"
      width={small ? 83 : 107}
      height={small ? 20 : 26}
      unoptimized
      className={small ? "h-5 w-auto" : "h-[26px] w-auto"}
    />
  );
}

function PlanIcon({
  icon,
  iconGolden,
  selected,
}: {
  icon: string;
  iconGolden: string;
  selected: boolean;
}) {
  return (
    <span
      className={cn(
        "flex h-14 w-14 shrink-0 items-center justify-center transition-colors",
        selected ? "bg-[#99804A]/25" : "bg-white/[0.06]"
      )}
    >
      <Image
        src={selected ? iconGolden : icon}
        alt=""
        width={40}
        height={40}
        className={cn("h-6 w-6 object-contain", icon.includes("Breeze") && "scale-[1.7]")}
      />
    </span>
  );
}


/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

/**
 * Challenge configurator + checkout. `embedded` renders it inside the trader dashboard
 * (Figma "Challenges"): no marketing headline, page padding or side glow — the dashboard supplies those.
 */
export function CheckoutPage({ embedded = false, accountEmail = "" }: { embedded?: boolean; accountEmail?: string } = {}) {
  // Embedded checkout fields (dashboard only). The backend checks both codes and computes the price.
  const [coupon, setCoupon] = useState("");
  const [referral, setReferral] = useState("");
  // A code from a referral link is filled in already
  useEffect(() => {
    if (embedded) setReferral(getStoredReferralCode());
  }, [embedded]);
  const [agreed, setAgreed] = useState(false);
  const [needsAgreement, setNeedsAgreement] = useState(false);

  const [planId, setPlanId] = useState<(typeof PLANS)[number]["id"]>("breeze");
  const [amount, setAmount] = useState(100);

  const [profitTarget, setProfitTarget] = useState("10%");
  const [dailyLoss, setDailyLoss] = useState("3%");
  const [drawdown, setDrawdown] = useState("6%");
  const [profitSplit, setProfitSplit] = useState("80%");

  // The home page links here with its selection (?plan=&amount=&pt=&dl=&ml=&split=)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const pick = PLANS.find((x) => x.id === q.get("plan"));
    if (pick) setPlanId(pick.id);
    const a = Number(q.get("amount"));
    if (Number.isInteger(a) && a >= MIN_AMOUNT) setAmount(a);
    const opt = (v: string | null, list: readonly string[], set: (x: string) => void) => v && list.includes(`${v}%`) && set(`${v}%`);
    opt(q.get("pt"), PROFIT_TARGETS, setProfitTarget);
    opt(q.get("dl"), DAILY_LOSS, setDailyLoss);
    opt(q.get("ml"), DRAWDOWN, setDrawdown);
    opt(q.get("split"), PROFIT_SPLITS, setProfitSplit);
  }, []);

  // Visitors from a referral link (/ref/<CODE> -> /?ref=<CODE>): keep the code, count the click, scroll to this section
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (embedded) return;
    const ref = (new URLSearchParams(window.location.search).get("ref") ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9_-]{1,32}$/.test(ref)) return;
    storeReferralCode(ref);
    // Click tracking must never block the visitor
    void api("/affiliates/clicks", { method: "POST", body: { code: ref } }).catch(() => undefined);
    // Short delay so the sections above have taken their height
    const t = setTimeout(() => sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 700);
    return () => clearTimeout(t);
  }, [embedded]);

  const isCustom = planId === "custom";
  // Custom par dropdowns ki values, baqi plans par un ki apni fixed rules
  // Products, fee range / step and limits from the backend (GET /payments/products): disabled products are hidden and the
  // fee range follows the per-account ceiling. The page never prices anything itself (QA CHK-09).
  const productsQ = useQuery({
    queryKey: ["payments", "products"],
    queryFn: () => api<{ payment: { min: number; max: number; step: number }; products: CatalogProduct[] }>("/payments/products"),
    staleTime: 60_000,
  });
  const catalog = productsQ.data;
  // Names, multipliers and rules come from the admin settings; the constants above only fill the page while loading
  const livePlans = PLANS.map((x) => {
    const c = catalog?.products.find((p) => p.key === PRODUCT_KEY[x.id]);
    if (!c) return x;
    const m = c.multiplier;
    return {
      ...x,
      name: c.name,
      multiplier: c.baseMultiplier,
      label: typeof m === "number" ? `${m}×` : `${m.min}-${m.max}×`,
      rules: x.rules && {
        profitTarget: x.challenge ? `${c.rules.profitTargetPct}%` : "None",
        maxLoss: `${c.rules.maxDrawdownPct}%`,
        dailyLoss: `${c.rules.dailyLossPct}%`,
        profitSplit: `${c.rules.profitSplitPct}%`,
      },
    };
  });
  const visiblePlans = catalog ? livePlans.filter((x) => catalog.products.some((c) => c.key === PRODUCT_KEY[x.id])) : livePlans;
  const plan = livePlans.find((p) => p.id === planId)!;
  const r: {
    profitTarget: string;
    maxLoss: string;
    dailyLoss: string;
    profitSplit: string;
  } = isCustom
      ? { profitTarget, maxLoss: drawdown, dailyLoss, profitSplit }
      : plan.rules!;
  useEffect(() => {
    if (catalog && !visiblePlans.some((x) => x.id === planId) && visiblePlans[0]) setPlanId(visiblePlans[0].id);
  }, [catalog, visiblePlans, planId]);

  // What the backend sells for this choice (POST /payments/quote): the server's multiplier, account size, floors and limits.
  // Only these numbers are shown for the selection; a stale answer (older selection) is ignored.
  const product = PRODUCT_KEY[planId];
  const custom = isCustom ? { profitTargetPct: parseFloat(profitTarget), dailyLossPct: parseFloat(dailyLoss), maxDrawdownPct: parseFloat(drawdown), profitSplitPct: parseFloat(profitSplit) } : undefined;
  const quoteKey = JSON.stringify({ product, amount, custom });
  type QuoteLimits = { minFee: number; maxFee: number; feeStep: number; maxAccountSize: number };
  const [quote, setQuote] = useState<{ key: string; multiplier: number; fundingAmount: number; initialDailyFloor: number; staticFloor: number; limits: QuoteLimits } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  // ACCOUNT_SIZE_LIMIT says which fee fits: offered as a one-click fix (never applied silently)
  const [ceilingFee, setCeilingFee] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api<{ multiplier: number; fundingAmount: number; initialDailyFloor: number; staticFloor: number; limits: QuoteLimits }>("/payments/quote", { method: "POST", body: JSON.parse(quoteKey) })
        .then((q) => {
          if (!alive) return;
          setQuote({ key: quoteKey, ...q });
          setQuoteError(null);
          setCeilingFee(null);
        })
        .catch((e) => {
          if (!alive) return;
          setQuoteError(errorText(e));
          const fit = e instanceof ApiError ? (e.details as { maxFee?: number } | undefined)?.maxFee : undefined;
          setCeilingFee(typeof fit === "number" ? fit : null);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [quoteKey]);
  const q = quote?.key === quoteKey ? quote : null;
  // While the quote for a new amount loads (slider drag), the last quote's multiplier for the same product/options is used
  const sameChoice = quote && JSON.stringify({ ...JSON.parse(quote.key), amount }) === quoteKey;
  const multiplier = q?.multiplier ?? (sameChoice ? quote.multiplier : plan.multiplier);
  const balance = q?.fundingAmount ?? amount * multiplier;
  // Server numbers only: "…" while the quote for the current selection is on its way
  const sized = (v: number | undefined, f: (n: number) => string) => (q && v !== undefined ? f(v) : quoteError ? "—" : "…");
  // Fee range of the selected product (the quote's exact limit wins; Capital Your Way depends on the choices)
  const listed = catalog?.products.find((c) => c.key === product)?.maxFee;
  const minFee = catalog?.payment.min ?? MIN_AMOUNT;
  const feeStep = catalog?.payment.step ?? 1;
  const maxFee = q?.limits.maxFee ?? (typeof listed === "number" ? listed : (listed?.max ?? MAX_AMOUNT));
  const codes = { coupon: coupon.trim() || undefined, referral: referral.trim() || undefined };
  const hasCode = embedded && !!(codes.coupon || codes.referral);
  const codeKey = JSON.stringify({ product, amount, ...(custom ? { custom } : {}), ...codes });
  const [priced, setPriced] = useState<{ key: string; discount: number; total: number; discountPct: number; error?: string } | null>(null);
  useEffect(() => {
    if (!hasCode) return;
    let alive = true;
    const t = setTimeout(() => {
      api<{ discount: number; total: number; discountPct: number }>("/payments/discount", { method: "POST", body: JSON.parse(codeKey) })
        .then((d) => alive && setPriced({ key: codeKey, ...d }))
        .catch((e) => alive && setPriced({ key: codeKey, discount: 0, total: JSON.parse(codeKey).amount, discountPct: 0, error: errorText(e) }));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [codeKey, hasCode]);
  const price = hasCode && priced?.key === codeKey ? priced : null;
  const checkingCode = hasCode && !price;
  const discount = price?.discount ?? 0;
  const total = price?.total ?? amount;
  const [pending, setPending] = useState(false);

  // Checkout (dashboard). With the backend's local free-checkout switch the account is created at once;
  // otherwise the trader is sent to the crypto payment page.
  const queryClient = useQueryClient();
  const [buying, setBuying] = useState(false);
  const [bought, setBought] = useState<{ name: string; size: number; stage: string } | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const getFunded = async () => {
    if (!agreed) return setNeedsAgreement(true);
    setBuying(true);
    setBuyError(null);
    setBought(null);
    setPending(false);
    try {
      const res = await api<{ free: boolean; pending?: boolean; invoiceUrl?: string; account?: { id: string; stage: string; startingBalance: string } }>("/payments/checkout", {
        method: "POST",
        body: { product, amount, ...(custom ? { custom } : {}), ...codes },
      });
      if (res.free && res.account) {
        setBought({ name: `Account #PE-${res.account.id.slice(-4).toUpperCase()}`, size: Number(res.account.startingBalance), stage: res.account.stage });
        // Terminal + dashboard account lists
        await queryClient.invalidateQueries({ queryKey: ["trading", "accounts"] });
      } else if (res.pending) {
        setPending(true);
      } else if (res.invoiceUrl) {
        window.location.href = res.invoiceUrl;
      }
    } catch (e) {
      setBuyError(errorText(e));
    } finally {
      setBuying(false);
    }
  };

  // Any whole dollar from $25 up to the plan's account size limit
  const STEP = 1;

  const setClamped = (n: number) => {
    const step = Math.max(STEP, feeStep);
    const snapped = minFee + Math.round(((n || minFee) - minFee) / step) * step;
    setAmount(Math.min(maxFee, Math.max(minFee, snapped)));
  };

  // Preset buttons pick that payment amount
  const addAmount = (n: number) => setClamped(n);

  // Keep the amount inside the selected plan's limit (for example after switching plans)
  useEffect(() => {
    const limit = ceilingFee ?? maxFee;
    if (catalog && amount > limit) setAmount(limit);
  }, [catalog, amount, maxFee, ceilingFee]);

  const sliderFill = Math.min(100, ((amount - minFee) / Math.max(1, maxFee - minFee)) * 100);

  const Root = embedded ? "div" : "main";

  return (
    <Root className={embedded ? "text-foreground" : "min-h-screen pt-[120px] text-foreground max-md:mt-2 "}>
      {/* Figma: 1440 frame, 80px side padding */}
      <section ref={sectionRef} className={cn("relative isolate w-full scroll-mt-[90px]", embedded ? "" : "px-6 pb-24 pt-11 sm:px-6 lg:px-20")}>
        {!embedded && (
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-x-clip">
            <LeftGlow
              width={690}
              trim={0}
              height={800}
              opacity={0.24}
              className="left-[-320px] bottom-[-220px]"
            />
          </div>
        )}

        {/* ============================ TOP: heading + fee summary ============================ */}
        {/* Embedded (dashboard): no headline, so the fee summary sits right and the crypto bar spans the full width (Figma). */}
        <div className={cn("grid items-start gap-8 lg:gap-10", !embedded && "lg:grid-cols-[minmax(0,1fr)_440px]")}>
          {embedded ? null : (
            <div className="min-w-0">
              <h1 className="text-[36px] font-normal leading-[1.1] tracking-[-0.03em] text-white md:text-[48px]">
                Crypto Payments.
                <br />
                Greater Trading Potential.
              </h1>
              <p className="mt-5 max-w-[560px] text-[14px] leading-[20px] text-muted/90 md:text-[16px]">
                Pick your account size, customize your payment amount, and check
                out with crypto in just a few steps. Your pricing stays protected
                throughout the checkout process.
              </p>
            </div>
          )}

          <aside className="flex min-w-0 flex-col lg:pt-1">
            {/* Fee -> Balance */}
            <div className={cn("flex items-start gap-6", embedded ? "justify-end" : "lg:justify-end")}>
              <div>
                <p className="text-[11px] leading-4 text-white/30">Challenge Fee</p>
                <p className="mt-1.5 text-[26px] leading-[28px] text-white">
                  {money(amount)}
                </p>
              </div>
              <span className="mt-6 text-white/40">→</span>
              <div>
                <p className="text-[11px] leading-4 text-white/30">Account Balance</p>
                <p className="mt-1.5 text-[26px] leading-[28px] text-white">
                  {sized(q?.fundingAmount, moneyWhole)}
                </p>
              </div>
            </div>
            <div className={cn("mt-4 flex flex-wrap items-center gap-4 text-[11px] leading-4 text-white/30", embedded ? "justify-end" : "lg:justify-end")}>
              <span className="flex items-center gap-1.5">
                <CheckBadge /> No KYC required
              </span>
              <span className="flex items-center gap-1.5">
                <CheckBadge />
                {multiplier}× trading capital
              </span>
            </div>

            {/* Cryptocurrency picker */}
            {/* Info row, not a control (no hover). Figma: transparent fill, faint 1px border, white/6 icon tile. */}
            <div className="mt-4 flex h-[64px] w-full items-center justify-between border border-white/[0.05] bg-transparent px-3.5 text-left">
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center bg-white/[0.06]">
                  <Image
                    src="/images/checked/btc.svg"
                    alt="Bitcoin"
                    width={20}
                    height={20}
                    className="h-5 w-5 object-contain"
                  />
                </span>
                <span>
                  <span className="block text-[12px] leading-4 text-white/80">
                    Cryptocurrency
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-3 text-white/30">
                    Choose your coin and network at checkout
                  </span>
                </span>
              </span>
              <CoinStack />
            </div>
          </aside>
        </div>

        {/* ============================ MAIN PANEL (full width) ============================ */}
        <div className="mt-8 border border-white/10 bg-white/[0.02] p-4 sm:p-6">
          {/* ---------- Choose Your Path ---------- */}
          <div>
            <SectionChip>Choose Your Path To Funding</SectionChip>

            {/* Dashboard has a 256px sidebar, so 4 columns only fit from xl; the homepage is full width. */}
            <div className={cn("mt-4 grid gap-3 sm:grid-cols-2", embedded ? "xl:grid-cols-4" : "lg:grid-cols-4")}>
              {visiblePlans.map((p) => {
                const selected = p.id === planId;
                // Selected card: the server quote. Other cards: their fixed multiplier (Capital Your Way: once selected)
                const cap = catalog?.products.find((c) => c.key === PRODUCT_KEY[p.id as keyof typeof PRODUCT_KEY])?.maxFee;
                const price = p.id === planId ? balance : Math.min(amount, typeof cap === "number" ? cap : amount) * p.multiplier;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPlanId(p.id)}
                    aria-pressed={selected}
                    ref={(el) => {
                      if (!el) return;
                      el.style.setProperty(
                        "background",
                        selected
                          ? "linear-gradient(rgba(153,128,74,0.22), rgba(153,128,74,0.22)), #1E1B15"
                          : "#232323",
                      );
                      el.style.setProperty("border-width", "1px", "important");
                    }}
                    className={cn(
                      "relative isolate flex h-[84px] w-full items-center overflow-hidden border-solid px-3 text-left transition-colors",
                      "outline-none focus:outline-none focus-visible:outline-none focus:ring-0 active:shadow-none",
                      "[box-shadow:none!important] [filter:none!important] [-webkit-tap-highlight-color:transparent]",
                      "before:!hidden after:!hidden",
                      selected
                        ? "border-[#99804A]/60"
                        : "border-white/[0.06] hover:border-white/20",
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <PlanIcon icon={p.icon} iconGolden={p.iconGolden} selected={selected} />
                      <span>
                        <span className="block text-[13px] leading-4 text-white/80">
                          {p.name}
                        </span>
                        <span
                          className={cn(
                            "mt-1 block text-[24px] leading-[28px]",
                            selected ? "text-[#B79F68]" : "text-white",
                          )}
                        >
                          {p.label}
                        </span>
                      </span>
                    </span>

                    {/* radio */}
                    <span
                      className={cn(
                        "absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full border-[1.5px]",
                        selected ? "border-[#C9B27C]" : "border-white/60",
                      )}
                    >
                      {selected && <span className="h-2.5 w-2.5 rounded-full bg-[#C9B27C]" />}
                    </span>

                    {/* price */}
                    <span className="absolute bottom-3 right-3 text-[15px] leading-none text-white">
                      {moneyWhole(price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ---------- Build Your Rules: sirf "Capital Your Way" par ---------- */}
          {isCustom && (
            <div className="mt-7">
              <SectionChip>Capital Your Way</SectionChip>

              {/* Dropdowns: sirf "Capital Your Way" par */}
              <Panel className="mt-4 grid gap-x-4 gap-y-5 px-4 py-5 sm:grid-cols-2 lg:grid-cols-4">
                <SelectField
                  label="Profit Target"
                  value={profitTarget}
                  options={PROFIT_TARGETS}
                  onChange={setProfitTarget}
                />
                <SelectField
                  label="Daily Loss"
                  value={dailyLoss}
                  options={DAILY_LOSS}
                  onChange={setDailyLoss}
                />
                <SelectField
                  label="Static Max Drawdown"
                  value={drawdown}
                  options={DRAWDOWN}
                  onChange={setDrawdown}
                />
                <SelectField
                  label="Starting Profit Split"
                  value={profitSplit}
                  options={PROFIT_SPLITS}
                  onChange={setProfitSplit}
                />
              </Panel>
            </div>
          )}

          {/* ---------- Choose Payment Amount: hamesha dikhega ---------- */}
          <div className="mt-7">
            <SectionChip>Choose Payment Amount</SectionChip>

            <Panel className="mt-4 flex flex-col gap-6 px-4 py-5 lg:flex-row lg:items-center lg:gap-10">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex h-[34px] items-center gap-2 bg-white/[0.06] px-3">
                  <span className="text-[10px] text-white/50">USD:</span>
                  <span className="text-[14px] text-white">$</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={minFee}
                    max={maxFee}
                    step={STEP}
                    value={amount}
                    onChange={(e) => setClamped(Number(e.target.value))}
                    className="-ml-1.5 w-12 bg-transparent text-[14px] text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <LuChevronsUpDown className="pointer-events-none h-3.5 w-3.5 text-white/60" />
                </label>

                {PRESETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => addAmount(v)}
                    className={cn(
                      "h-[34px] border bg-transparent px-3 text-[12px] font-normal outline-none transition-colors",
                      amount === v
                        ? "border-[#99804A]/70 text-white/70"
                        : "border-white/[0.06] text-white/50 hover:border-white/15",
                    )}
                  >
                    ${v.toLocaleString("en-US")}
                  </button>
                ))}
              </div>

              <div className="min-w-0 flex-1">
                <input
                  type="range"
                  min={minFee}
                  max={maxFee}
                  step={STEP}
                  value={amount}
                  onChange={(e) => setClamped(Number(e.target.value))}
                  aria-label="Payment amount"
                  style={{
                    background: `linear-gradient(90deg, #FFFFFF 0%, #99804A ${sliderFill}%, rgba(255,255,255,0.08) ${sliderFill}%, rgba(255,255,255,0.08) 100%)`,
                  }}
                  className="h-[6px] w-full cursor-pointer appearance-none rounded-full outline-none
    [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white
    [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
                />
                <div className="mt-3 flex justify-between text-[10px] leading-3 text-white/40">
                  <span>${minFee}</span>
                  <span>${maxFee.toLocaleString("en-US")}</span>
                </div>
                {quoteError && (
                  <p role="alert" className="mt-2 text-[11px] text-[#E5484D]">
                    {quoteError}
                    {ceilingFee !== null && ceilingFee < amount && (
                      <button type="button" onClick={() => setClamped(ceilingFee)} className="ml-2 underline underline-offset-2">
                        Use ${ceilingFee.toLocaleString("en-US")}
                      </button>
                    )}
                  </p>
                )}
              </div>
            </Panel>
          </div>

          {/* ---------- Discounts (hamesha dikhta hai) ---------- */}

          {/* ---------- Your Challenge ---------- */}
          <div className="mt-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SectionChip>Your Challenge</SectionChip>
              <a
                href={`/rules${RULE_HASH[planId]}`}
                className="group ml-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-white/80 hover:text-white"
              >
                <span className="underline underline-offset-2">
                  Compare Account Rules
                </span>
                <LuArrowUpRight className="h-3 w-3" />
              </a>
            </div>

            {/* Gold gradient panel: 10px left/right gold border, horizontal gradient fill */}
            <div
              className="mt-4 border-x-[10px] border-solid border-[#99804A] py-2"
              style={{
                background:
                  "linear-gradient(90deg, rgba(153,128,74,0) 0%, rgba(153,128,74,0.32) 55%, rgba(153,128,74,0.1) 100%)",
              }}
            >
              <div className="mx-auto w-full max-w-[1000px]">
                {/* row 1 */}
                <div className="grid grid-cols-2 lg:grid-cols-5">
                  <Stat label="Challenge phase" value={plan.challenge ? "Yes" : "No"} className={cn(V, H)} />
                  <Stat label="Profit target" value={r.profitTarget} className={cn(H, LV)} />
                  <Stat label="Max loss" value={r.maxLoss} className={cn(V, H)} />
                  <Stat label="Daily loss limit" value={r.dailyLoss} className={cn(H, LV)} />
                  <Stat
                    label="Initial daily equity floor"
                    value={sized(q?.initialDailyFloor, moneyWhole)}
                    className="max-lg:hidden"
                  />
                </div>

                {/* desktop par dono rows ke darmiyan line (sides se gap ke saath) */}
                <div className="mx-8 max-lg:hidden" style={{ height: 1, background: "rgba(255,255,255,0.07)" }} />

                {/* row 2 */}
                <div className="grid grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.6fr]">
                  <Stat
                    label="Static equity floor"
                    value={sized(q?.staticFloor, moneyWhole)}
                    className={cn(V, H)}
                  />
                  <Stat label="Minimum days" value="0" className={cn(H, LV)} />
                  <Stat
                    label="Payout split"
                    value={r.profitSplit}
                    className={cn(H, LV, "max-lg:col-span-2 max-lg:before:left-16 max-lg:before:right-16")}
                  />
                  <Stat
                    label="Payout frequency"
                    value="One every 24 hours · $20 minimum"
                    className="max-lg:col-span-2 max-lg:[&>span:last-child]:text-[15px]"
                  />
                </div>
              </div>
            </div>

            {/* Payment summary strip */}

            {/* Agreement */}

            {embedded ? (
              /* Dashboard (Figma "Challenges"): trade-with + codes on the left, payment summary + agreement on the right */
              <div className="mt-5 grid gap-[16px] lg:grid-cols-[minmax(0,583fr)_minmax(0,472fr)]">
                <div>
                  <div className="border border-white/[0.06] bg-white/[0.03]">
                    <div className="px-5 pb-4 pt-4">
                      <p className="text-[11px] leading-4 text-white/40">You&apos;ll Trade With</p>
                      <p className="mt-1 text-[30px] leading-[36px] tracking-[-0.02em] text-white">{sized(q?.fundingAmount, money)}</p>
                      <p className="mt-1.5 text-[10px] leading-4 text-white/50">
                        {multiplier}× on your {money(amount)} payment · {plan.name}
                      </p>
                    </div>
                    <div className="grid gap-4 border-t border-white/[0.06] px-5 pb-5 pt-4 sm:grid-cols-2">
                      <TextField label="Coupon Code" placeholder="Enter coupon" value={coupon} onChange={setCoupon} />
                      <TextField label="Affiliate Referral Code" placeholder="Enter referral code" value={referral} onChange={setReferral} />
                      {hasCode && (
                        <p role="status" className={cn("text-[11px] sm:col-span-2", price?.error ? "text-[#E5484D]" : "text-[#C9B27C]")}>
                          {!price ? "Checking code…" : price.error ?? (price.discount > 0 ? `${price.discountPct}% discount applied` : "Referral code applied")}
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="mt-4 text-[11px] leading-[1.55] text-white/40">
                    Your plan determines your trading power and account size. Discounts apply only to the activation fee and do not
                    change your selected account size. The activation fee covers access to your chosen plan. It is not a trading
                    deposit or an amount added to your trading balance. Review your account size, applicable fee, trading rules, and
                    additional conditions before completing your purchase. All account settings, pricing, and plan conditions are
                    finalized at checkout.
                  </p>
                </div>

                <div className="border border-white/[0.06] bg-white/[0.03] p-5">
                  <dl className="space-y-3 text-[12px] leading-4">
                    <div className="flex justify-between">
                      <dt className="text-white/50">Payment amount</dt>
                      <dd className="text-white/80">{money(amount)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-white/50">Coupon discount</dt>
                      <dd className="text-white/80">-{money(discount)}</dd>
                    </div>
                  </dl>
                  <div className="mt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] text-white/60">You pay today</span>
                      <span className="text-[24px] leading-none text-white">{money(total)}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-4 text-[12px]">
                      <span className="text-white/50">Funding account linked to:</span>
                      <span className="truncate text-white">{accountEmail}</span>
                    </div>
                  </div>
                  <label className="mt-5 flex cursor-pointer items-start gap-3 text-[12px] leading-[1.45] text-white/70">
                    {/* Custom box: gold outline; checked = gold fill with a black tick (native input stays for a11y). */}
                    <span className="relative mt-0.5 h-4 w-4 shrink-0">
                    <input
                      type="checkbox"
                      checked={agreed}
                      onChange={(e) => {
                        setAgreed(e.target.checked);
                        if (e.target.checked) setNeedsAgreement(false);
                      }}
                      className="peer absolute inset-0 h-4 w-4 cursor-pointer appearance-none border border-[#99804A] bg-transparent checked:bg-[#99804A] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#99804A]"
                    />
                    <LuCheck aria-hidden className="pointer-events-none absolute inset-0 m-auto hidden h-3 w-3 text-black peer-checked:block" strokeWidth={3} />
                    </span>
                    I have read, understood, and agree to all rules and conditions outlined above.
                  </label>
                  <button
                    type="button"
                    // Figma keeps the button white; without the agreement it explains instead of submitting.
                    onClick={() => void getFunded()}
                    disabled={buying || !!quoteError || checkingCode || !!price?.error}
                    className="mt-5 flex h-[44px] w-full items-center justify-center bg-white text-[14px] text-black outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[#99804A] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {buying ? "Creating your account…" : "Get Funded"}
                  </button>
                  {needsAgreement && (
                    <p role="alert" className="mt-2 text-[11px] text-[#E5484D]">
                      Please agree to the rules and conditions to continue.
                    </p>
                  )}
                  {pending && (
                    <p role="status" className="mt-3 text-[12px] text-white/80">
                      Order received. Nothing to pay; your account will be issued after review.
                    </p>
                  )}
                  {(buyError || quoteError) && (
                    <p role="alert" className="mt-2 text-[11px] text-[#E5484D]">
                      {buyError ?? quoteError}
                    </p>
                  )}
                  {bought && (
                    <div role="status" className="mt-3 border border-[#99804A]/40 bg-[#99804A]/10 p-3 text-[12px] leading-[1.5] text-white/80">
                      <p className="text-white">
                        {bought.name} created · {moneyWhole(bought.size)} {bought.stage === "FUNDED" ? "funded account" : "challenge"}
                      </p>
                      <p className="mt-1 flex gap-4">
                        <Link href="/terminal" className="text-[#C9B27C] underline underline-offset-2">
                          Open terminal
                        </Link>
                        <Link href="/dashboard" className="text-[#C9B27C] underline underline-offset-2">
                          Go to dashboard
                        </Link>
                      </p>
                    </div>
                  )}
                  <div className="mt-4 flex items-center gap-3 text-[11px] text-white/40">
                    <CoinStack small />
                    Crypto Accepted
                  </div>
                </div>
              </div>
            ) : (
              /* Homepage: Get Funded goes to sign-up (whole bar is the link). Dashboard uses its own checkout above. */
              <Link
                href={`/dashboard/challenges?plan=${planId}&amount=${amount}${isCustom ? `&pt=${parseFloat(profitTarget)}&dl=${parseFloat(dailyLoss)}&ml=${parseFloat(drawdown)}&split=${parseFloat(profitSplit)}` : ""}`}
                style={{ background: "linear-gradient(90deg, #FFFFFF 0%, #99804A 100%)" }}
                className="mt-5 flex h-[52px] w-full items-center justify-center gap-2 text-black outline-none focus-visible:ring-2 focus-visible:ring-[#99804A]"
              >
                <span className="text-[14px]">Get Funded</span>
                <span className="text-[22px] leading-none">{money(total)}</span>
              </Link>
            )}

          </div>
        </div>
      </section>
    </Root>
  );
}