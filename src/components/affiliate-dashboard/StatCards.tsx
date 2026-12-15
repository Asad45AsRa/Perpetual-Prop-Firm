"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";
import { errorText } from "@/components/terminal/tradingApi";
import { DASH_ASSETS, type StatCardData } from "./data";
import { useCommissionSummary, useOverview, usd } from "./affiliateApi";
import { Panel, PanelNote } from "./Panel";

function StatCard({ label, value, icon, iconSize, delta, caption, sparkline, highlight }: StatCardData) {
  return (
    <article
      className={cn(
        "relative h-[150px] overflow-hidden border-[0.7px] border-white/[0.13] px-[14.3px] pt-[18.3px] backdrop-blur-[10px]",
        highlight
          ? "bg-[linear-gradient(119.94deg,#FFFFFF_0%,#99804A_100.9%)]"
          : "bg-[linear-gradient(180deg,rgba(255,255,255,0.1),rgba(153,128,74,0.1))]",
      )}
    >
      <p className={cn("text-[12px] leading-[1.3]", highlight ? "text-ink/70" : "text-white/50")}>{label}
      </p>
      <p
        className={cn(
          "mt-[10.4px] text-[35px] leading-[1.3] tracking-[-0.7px]",
          highlight ? "text-ink" : "text-white",
        )}
      >
        {value}
      </p>

      {delta && (
        <span className="absolute left-[14.3px] top-[102.3px] bg-[#47a847]/[0.12] px-[10px] py-[7px] text-[12px] leading-normal text-[#47a847]">
          {delta}
        </span>
      )}
      {caption && (
        <p className={cn("absolute left-[14.3px] top-[109.3px] text-[12px] leading-normal", highlight ? "text-ink/70" : "text-white/50")}>
          {caption}
        </p>
      )}

      <span
        className={cn(
          "absolute right-[17px] top-[18.3px] flex h-[34.1px] w-[34.1px] items-center justify-center border-[0.57px] border-white/[0.06]",
          highlight ? "bg-ink/20" : "bg-white/[0.06]",
        )}
      >
        <Image
          src={icon}
          alt=""
          width={iconSize}
          height={iconSize}
          // SVG icons are served as-is; raster icons (level gems) go through the optimizer.
          unoptimized={icon.endsWith(".svg")}
          className="object-contain"
          style={{ width: iconSize, height: iconSize }}
        />
      </span>

      {sparkline && (
        <Image
          src={sparkline}
          alt=""
          width={109}
          height={41}
          unoptimized
          className="absolute bottom-[19px] right-[17px] h-[41px] w-[min(109.5px,calc(100%-150px))]"
        />
      )}
    </article>
  );
}

export function StatCards({ items }: { items: StatCardData[] }) {
  return (
    <div className="grid grid-cols-1 gap-[16px] min-[520px]:grid-cols-2 xl:grid-cols-4">
      {items.map((s) => (
        <StatCard key={s.label} {...s} />
      ))}
    </div>
  );
}

const DASH = "—";

/** Overview cards: GET /affiliates/overview. */
export function OverviewStats() {
  const { data, error } = useOverview();
  if (error) return <Panel><PanelNote error>{errorText(error)}</PanelNote></Panel>;
  const s = data?.stats;
  return (
    <StatCards
      items={[
        {
          label: "Total Referrals",
          value: s ? String(s.totalReferrals) : DASH,
          icon: `${DASH_ASSETS}/icons/stat-referrals.svg`,
          iconSize: 22,
          delta: s && `+${s.referralsThisMonth} this month`,
          sparkline: `${DASH_ASSETS}/sparkline-referrals.svg`,
        },
        {
          label: "Total Commissions",
          value: s ? usd(s.totalCommissions) : DASH,
          icon: `${DASH_ASSETS}/icons/stat-commissions.svg`,
          iconSize: 21,
          delta: s && `+${usd(s.commissionsThisMonth)} this month`,
          sparkline: `${DASH_ASSETS}/sparkline-commissions.svg`,
        },
        {
          label: "Pending Payout",
          value: s ? usd(s.pendingPayout) : DASH,
          icon: `${DASH_ASSETS}/icons/stat-payout.svg`,
          iconSize: 21,
          caption: s && (Number(s.inHold) > 0 ? `${usd(s.inHold)} still in hold` : "Ready to withdraw"),
          highlight: true,
        },
        {
          label: "Conversion Rate",
          value: s ? `${s.conversionRate}%` : DASH,
          icon: `${DASH_ASSETS}/icons/stat-conversion.svg`,
          iconSize: 21,
          caption: s ? `${s.clicks} clicks · ${s.signups} signups` : "Clicks to signups",
        },
      ]}
    />
  );
}

/** Commissions page cards: GET /affiliates/commissions/summary. */
export function CommissionStats() {
  const { data, error } = useCommissionSummary();
  if (error) return <Panel><PanelNote error>{errorText(error)}</PanelNote></Panel>;
  return (
    <StatCards
      items={[
        { label: "Commission rate", value: data ? `${data.commissionPct}%` : DASH, caption: data && `Level ${data.level}`, icon: `${DASH_ASSETS}/icons/stat-commission-rate.svg`, iconSize: 21 },
        { label: "Recurring", value: data ? `${data.recurringPct}%` : DASH, caption: "On renewals", icon: `${DASH_ASSETS}/icons/stat-recurring.svg`, iconSize: 21 },
        { label: "This month", value: data ? usd(data.thisMonth) : DASH, caption: "Earned so far", icon: `${DASH_ASSETS}/icons/stat-this-month.svg`, iconSize: 20 },
        { label: "All time", value: data ? usd(data.allTime) : DASH, caption: "Since you joined", icon: `${DASH_ASSETS}/icons/stat-all-time.svg`, iconSize: 21 },
      ]}
    />
  );
}
