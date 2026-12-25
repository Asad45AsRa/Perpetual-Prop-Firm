"use client";

import Image from "next/image";
import { useLeaderboard } from "./leaderboardApi";
import { DEFAULT_AVATAR, displayName, useAccounts, useMe } from "./traderApi";

/** Figma "Home" profile banner: gold-lit card with avatar, name, join line, status chips and rank tile. */
export function ProfileCard() {
  const rank = useLeaderboard().data?.you?.rank;
  const { data: me } = useMe();
  const { data: accounts } = useAccounts();
  const user = me?.user;
  const joined = user ? `Joined ${new Date(user.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}` : "";
  const funded = !!accounts?.some((a) => a.stage === "FUNDED");

  return (
    <section
      aria-label="Trader profile"
      className="relative overflow-hidden border-[0.7px] border-white/[0.13] bg-ink"
    >
      {/* Figma banner: dark textured stone with gold light in both bottom corners */}
            <Image
        src="/images/trader-dashboard/profile-banner.webp"
        alt=""
        aria-hidden
        fill
        priority
        sizes="(min-width: 1280px) 608px, 100vw"
        className="pointer-events-none select-none object-cover object-bottom"
      />
      <div className="relative flex items-center gap-[14px] px-[14px] pb-[18px] pt-[34px] sm:flex-wrap sm:gap-x-[18px] sm:gap-y-[14px] sm:px-[20px] sm:py-[18px]">
        <span className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-full border-2 border-[#E9D9AE] shadow-[0_8px_24px_rgba(0,0,0,0.45)] sm:h-[96px] sm:w-[96px]">
          <Image src={user?.avatar ?? DEFAULT_AVATAR} alt="" fill sizes="288px" className="object-cover" priority />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="text-[24px] font-normal leading-[1.15] tracking-[-0.5px] text-white sm:text-[30px]">{displayName(user) || " "}</h2>
          <p className="mt-[4px] flex items-start gap-[6px] text-[12px] leading-[1.3] text-white/60">
            {/* Figma: 13px calendar icon before the join line */}
            <Image src="/images/trader-dashboard/calendar.svg" alt="" width={13} height={13} unoptimized className="mt-[1px] h-[13px] w-[13px] shrink-0" />
            {/* shortcut: no "Top x%" until the backend has a leaderboard / ranking endpoint. */}
            <span>{joined} · Perpeye Trader</span>
          </p>
          <div className="mt-[10px] flex flex-wrap gap-[8px]">
            {/* Figma: green chip with a left rule, no dot. Only for traders with a funded account. */}
            {funded && (
              <span className="inline-flex h-[22px] items-center whitespace-nowrap border-l-[1.5px] border-[#1CB75A] bg-[#1CB75A]/[0.12] px-[10px] text-[11px] leading-normal text-[#1CB75A]">Funded Trader</span>
            )}
            {/* Figma: blue verified badge + plain grey label, no chip background */}
            <span className="inline-flex h-[22px] items-center gap-[5px] whitespace-nowrap text-[12px] leading-normal text-white/70">
              <Image src="/images/trader-dashboard/verified.svg" alt="" width={11} height={11} unoptimized className="h-[11px] w-[11px]" />
              Verified
            </span>
          </div>
        </div>

        <div className="flex flex-col justify-center border-l-[1.5px] border-gold-accent bg-white/[0.06] backdrop-blur-[6px] max-sm:absolute max-sm:right-[10px] max-sm:top-[10px] max-sm:h-[42px] max-sm:min-w-[60px] max-sm:px-[9px] sm:h-[58px] sm:min-w-[84px] sm:px-[14px]">
          <span className="text-[9px] uppercase leading-none sm:text-[10px] tracking-[0.06em] text-white/50">Rank</span>
          {/* Position on the 15-day leaderboard ("—" until a closed trade) */}
          <span className="mt-[5px] text-[18px] leading-none sm:mt-[6px] sm:text-[22px] tracking-[-0.4px] text-white">{rank ? `#${rank}` : "—"}</span>
        </div>
      </div>
    </section>
  );
}
