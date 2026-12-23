"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { FOOTER_NAV, NAV, type NavItem } from "@/components/trader-dashboard/TraderSidebar";
import { TraderNavIcon } from "@/components/trader-dashboard/TraderNavIcon";
import { TRADER_BASE } from "@/components/trader-dashboard/data";
import { TERMINAL_ASSETS } from "./data";

function RailLink({ item, active }: { item: NavItem; active: boolean }) {
  const { label, href, icon: Icon, locked } = item;
  const glyph = typeof Icon === "string" ? <TraderNavIcon name={Icon} active={active} /> : <Icon aria-hidden className="h-[19px] w-[19px] text-white/50" />;
  const cls = cn(
    "flex h-[44px] w-[44px] items-center justify-center border-l-2 transition-colors",
    active ? "border-gold-accent bg-[linear-gradient(90deg,rgb(var(--accent)/0.3),rgb(var(--accent)/0))]" : "border-transparent hover:bg-white/[0.03]",
  );
  if (locked) {
    return (
      <span aria-disabled="true" title={`${label} unlocks soon`} className={cn(cls, "cursor-not-allowed opacity-70 hover:bg-transparent")}>
        {glyph}
        <span className="sr-only">{label} (locked)</span>
      </span>
    );
  }
  return (
    <Link href={href} title={label} aria-label={label} aria-current={active ? "page" : undefined} className={cls}>
      {glyph}
    </Link>
  );
}

/** Figma terminal sidebar: the trader nav collapsed to a 71px icon rail (labels as tooltips). Desktop only. */
export function TerminalRail() {
  const pathname = usePathname();
  const isActive = (i: NavItem) => pathname === i.href || !!i.also?.includes(pathname);

  return (
    <aside className="sticky top-0 hidden h-screen max-h-[900px] w-[71px] shrink-0 flex-col items-center border-r-[0.7px] border-white/[0.13] bg-ink lg:flex">
      <Link href={TRADER_BASE} aria-label="Perpeye home" className="mt-[36.6px]">
        <Image src={`${TERMINAL_ASSETS}/logo-mark.svg`} alt="" width={25} height={25} unoptimized priority className="h-[25.25px] w-[25.37px]" />
      </Link>
      <nav aria-label="Trader" className="mt-[42px] flex flex-col gap-[6px]">
        {NAV.map((item) => (
          <RailLink key={item.label} item={item} active={isActive(item)} />
        ))}
      </nav>
      <nav aria-label="Account" className="mb-[19px] mt-auto flex flex-col gap-[6px] pt-[40px]">
        {FOOTER_NAV.map((item) => (
          <RailLink key={item.label} item={item} active={isActive(item)} />
        ))}
      </nav>
    </aside>
  );
}
