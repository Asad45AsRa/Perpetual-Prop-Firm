"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";
import { errorText } from "@/components/terminal/tradingApi";
import { LEVEL_ART, useCommissionSummary, type CommissionSummary } from "../affiliateApi";
import { Panel, PanelNote } from "../Panel";

type Level = CommissionSummary["levels"][number];
/** Icon box (natural aspect) inside a 24px slot (Figma). */
const ICON_SIZE = { AXIS: { w: 20, h: 18 }, ONYX: { w: 12, h: 21 }, APEX: { w: 16, h: 21 } };

const COLS = "grid grid-cols-[1.6fr_1.6fr_1.6fr_1fr] items-center px-[16px]";

/** Level → referrals → commission → recurring table (Figma "Commissions"); cards on mobile. */
export function CommissionLevels() {
  const { data, error } = useCommissionSummary();
  const levels = data?.levels ?? [];
  const rows = levels.map((l) => ({ l, referrals: l.range, commission: `${l.commissionPct}%`, recurring: `${l.recurringPct}%` }));

  return (
    <Panel>
      {/* Tablet / laptop: table */}
      <table className="hidden w-full border-separate border-spacing-0 text-left sm:table">
        <caption className="sr-only">Commission rates by level</caption>
        <thead>
          <tr className={cn(COLS, "h-[42px] bg-white/[0.03] text-[12px] leading-[1.3] text-white/30")}>
            <th className="font-normal">Level</th>
            <th className="font-normal">Referrals</th>
            <th className="font-normal">Commission</th>
            <th className="text-right font-normal">Recurring</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ l, referrals, commission, recurring }) => (
            <tr
              key={l.level}
              aria-current={l.current || undefined}
              className={cn(COLS, "h-[52px] border-t-[0.7px] border-white/[0.06] text-[13px] leading-normal text-white", l.current && "bg-gold-accent/[0.08]")}
            >
              <th scope="row" className="font-normal">
                <LevelName level={l} />
              </th>
              <td className="text-white/70">{referrals}</td>
              <td className="text-white/70">{commission}</td>
              <td className="text-right text-white/70">{recurring}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Mobile: one card per level */}
      <ul className="flex flex-col sm:hidden">
        {rows.map(({ l, referrals, commission, recurring }, i) => (
          <li key={l.level} className={cn("px-[16px] py-[14px]", i > 0 && "border-t-[0.7px] border-white/[0.06]", l.current && "bg-gold-accent/[0.08]")}>
            <LevelName level={l} />
            <dl className="mt-[10px] grid grid-cols-3 gap-2 text-[12px] leading-[1.3]">
              {(
                [
                  ["Referrals", referrals],
                  ["Commission", commission],
                  ["Recurring", recurring],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-white/30">{k}</dt>
                  <dd className="mt-[2px] text-[13px] text-white">{v}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      {error ? <PanelNote error>{errorText(error)}</PanelNote> : !data && <PanelNote>Loading…</PanelNote>}
    </Panel>
  );
}

function LevelName({ level }: { level: Level }) {
  const art = { ...LEVEL_ART[level.level], ...ICON_SIZE[level.level] };
  return (
    <span className="flex items-center gap-[10px] text-[13px] text-white">
      <span className="flex h-[24px] w-[24px] shrink-0 items-center justify-center">
        <Image
          src={art.image}
          alt=""
          width={art.w}
          height={art.h}
          sizes="24px"
          className="object-contain"
          style={{ width: art.w, height: art.h }}
        />
      </span>
      {level.level}
      {level.current && <span className="text-[11px] text-gold-accent">Current</span>}
    </span>
  );
}
