"use client";
/* eslint-disable @next/next/no-img-element -- decorative glow SVG */

import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { errorText } from "@/components/terminal/tradingApi";
import { DEFAULT_AVATAR } from "@/components/trader-dashboard/traderApi";
import { DASH_ASSETS } from "./data";
import { usd, useLeaderboard, type BoardEntry } from "./affiliateApi";
import { Panel, PanelNote, PanelTitle, StatusChip, PagerButton } from "./Panel";

const PAGE_SIZE = 6;

export function Avatar({ src, size = 25 }: { src: string; size?: number }) {
  return (
    <span className="relative shrink-0 overflow-hidden rounded-full" style={{ width: size, height: size }}>
      {/* ~4× the slot so avatars stay sharp when the page is zoomed. */}
      <Image src={src} alt="" fill sizes={`${size * 4}px`} className="object-cover" />
    </span>
  );
}

function Row({ t }: { t: BoardEntry }) {
  return (
    <li className="grid h-[48px] grid-cols-[82px_1fr_auto] items-center border-b-[0.7px] border-white/[0.13] pl-px">
      <span className="text-[12px] leading-normal text-white/50">{String(t.rank).padStart(2, "0")}</span>
      <span className="flex min-w-0 items-center gap-[7px] text-[14px] leading-normal text-white">
        <Avatar src={t.avatar ?? DEFAULT_AVATAR} />
        <span className="truncate">{t.name}</span>
      </span>
      <span className="text-right text-[14px] leading-normal text-[#47a847]">{usd(t.earning)}</span>
    </li>
  );
}

/** Podium label offsets (Figma, relative to the 486px card). */
const PODIUM_POS: Record<number, string> = {
  1: "left-[calc(50%-39px)] top-[73px]",
  // 2nd/3rd sit 160px either side of centre; on narrow phones they clamp to a 12px inset so they never clip.
  2: "left-[max(12px,calc(50%-160px))] top-[117px]",
  3: "right-[max(12px,calc(50%-160px))] top-[117px]",
};

/** Large variant (full-width Leaderboard page, sm+): podium scaled 390 → 600px, labels scaled to match. */
const PODIUM_POS_LARGE: Record<number, string> = {
  1: "sm:top-[99px]",
  2: "sm:left-[max(12px,calc(50%-246px))] sm:top-[165px]",
  3: "sm:right-[max(12px,calc(50%-246px))] sm:top-[165px]",
};

type PodiumEntry = { place: number; name: string; avatar: string; earning: string };

/** Card-top glow + "Leaderboard / period / Live" header + gold podium (299px tall in Figma). Shared with the trader dashboard. */
export function LeaderboardHeader({ period, podium, large }: { period: string; podium: PodiumEntry[]; large?: boolean }) {
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[-70px] h-[143px] w-[434px] -translate-x-1/2">
        <div className="absolute inset-[-121.45%_-40.02%]">
          <img src={`${DASH_ASSETS}/glow-leaderboard.svg`} alt="" className="block h-full w-full max-w-none" />
        </div>
      </div>

      <div className={cn("relative h-[299px] shrink-0", large && "sm:h-[410px]")}>
        <div className="flex items-start justify-between px-[16px] pt-[16.7px]">
          <div>
            <PanelTitle>Leaderboard</PanelTitle>
            <p className="mt-[2px] text-[12px] leading-[1.3] text-white/50">{period}</p>
          </div>
          <StatusChip bordered className="h-[24px] text-[12px] leading-normal">
            Live
          </StatusChip>
        </div>

        <Image
          src={`${DASH_ASSETS}/podium.png`}
          alt=""
          width={large ? 600 : 390}
          height={large ? 214 : 139}
          sizes={large ? "(min-width: 640px) 600px, 390px" : "390px"}
          // object-contain + bottom anchor: on cards narrower than 390px the whole podium scales down instead of cropping the side steps.
          className={cn(
            "absolute left-1/2 top-[144px] h-[139px] w-[390px] max-w-[calc(100%-16px)] -translate-x-1/2 object-contain object-bottom",
            large && "sm:top-[170px] sm:h-[214px] sm:w-[600px]",
          )}
        />

        {podium.map((p) => (
          <div key={p.place} className={cn("absolute", PODIUM_POS[p.place], large && PODIUM_POS_LARGE[p.place])}>
            <p className="flex items-center gap-[7px] whitespace-nowrap text-[14px] leading-normal text-white">
              <Avatar src={p.avatar} />
              <span>
                <span className="sr-only">#{p.place} </span>
                {p.name}
              </span>
            </p>
            {/* Under the name (avatar 25px + 7px gap), clear of the podium step. Trader PnL can be negative (fees included): red then */}
            <p className={cn("mt-[3px] pl-[32px] text-[14px] leading-normal",p.earning.startsWith("-") ? "text-[#E14040]" : "text-[#47a847]")}>{p.earning}</p>
          </div>
        ))}
      </div>
    </>
  );
}

export function Leaderboard() {
  const [page, setPage] = useState(0);
  const { data, error, isPending } = useLeaderboard(page + 1, PAGE_SIZE);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const rows = data?.rows ?? [];
  const you = data?.you;
  const podium = (data?.podium ?? []).map((p) => ({ place: p.place, name: p.name, avatar: p.avatar ?? DEFAULT_AVATAR, earning: usd(p.earning) }));

  return (
    <Panel className="flex flex-col pb-[16px] xl:min-h-[833px]">
      <LeaderboardHeader period={data?.period.label ?? ""} podium={podium} />

      {/* Table header bar spans the full card width */}
      <div className="grid h-[42px] shrink-0 grid-cols-[82px_1fr_auto] items-center bg-ink px-[17px] text-[12px] leading-[1.3] text-white/30">
        <span>Rank</span>
        <span>Affiliate</span>
        <span className="text-right">Total Earning</span>
      </div>

      <ol className="px-[16px]">
        {rows.map((t) => (
          <Row key={`${t.rank}-${t.name}`} t={t} />
        ))}
      </ol>
      {error ? (
        <PanelNote error>{errorText(error)}</PanelNote>
      ) : isPending ? (
        <PanelNote>Loading…</PanelNote>
      ) : (
        podium.length === 0 && <PanelNote>No commissions earned in this period yet.</PanelNote>
      )}

      <div className="mt-[21px] flex justify-end gap-[9px] px-[16px]">
        <PagerButton label="Previous page" disabled={page === 0} onClick={() => setPage((p) => p - 1)} flip />
        <PagerButton label="Next page" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)} />
      </div>

      <div className="mt-auto px-[16px] pt-[32px]">
        <p className="pl-[5px] text-[12px] leading-[1.3] text-white/30">Your position</p>
        <div className="mx-[4.5px] mt-[11px] grid h-[48px] grid-cols-[75px_1fr_auto] items-center border-l-2 border-gold-accent bg-[linear-gradient(90deg,rgba(153,128,74,0.15),rgba(153,128,74,0))] pl-[14px] pr-[18px]">
          <span className="text-[12px] leading-normal text-white/50">{you?.rank ?? "—"}</span>
          <span className="flex min-w-0 items-center gap-[7px] text-[14px] leading-normal text-white">
            <Avatar src={you?.avatar ?? DEFAULT_AVATAR} />
            <span className="truncate">{you?.name ?? "—"}</span>
          </span>
          <span className="text-right text-[14px] leading-normal text-[#47a847]">{you ? usd(you.earning) : "—"}</span>
        </div>
        <p className="mt-[10px] pl-[5px] text-[12px] leading-[1.3] text-white/30">Leaderboard of live partners</p>
      </div>
    </Panel>
  );
}
