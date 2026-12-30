"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { formatUsd } from "@/components/affiliate-dashboard/data";
import { Notifications } from "@/components/affiliate-dashboard/Notifications";
import { UserMenu } from "@/components/affiliate-dashboard/UserMenu";
import { TRADER_BASE, TRADER_PAGE_HEADERS } from "./data";
import { DEFAULT_AVATAR, displayName, useLifetimePayouts, useMe, useRequireSignIn, useSignOut } from "./traderApi";
import { TraderSidebar } from "./TraderSidebar";
import { LifetimePayoutsDrawer } from "./payouts/PayoutCertificate";

/**
 * Figma: lifetime payouts pill left of the bell (hidden on phones to keep the header on one line). Also used by the terminal.
 * Opens the lifetime payout certificate drawer; phones reach the same certificate through the sidebar page.
 */
export function LifetimePayoutsPill() {
  const { data: total } = useLifetimePayouts();
  const [open, setOpen] = useState(false);
  return (
    <>
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-haspopup="dialog"
      className="hidden h-[41px] items-center gap-[9px] border-[0.57px] border-white/[0.13] bg-white/[0.03] pl-[5px] pr-[10px] transition-colors hover:bg-white/[0.06] md:flex"
    >
      {/* Figma tile: gold-tinted 32px box with a gold-gradient wallet */}
      <Image src="/images/trader-dashboard/lifetime-payouts.svg" alt="" width={32} height={32} unoptimized className="h-[32px] w-[32px]" />
      <span className="whitespace-nowrap text-[15px] leading-none text-white">{formatUsd(total ?? 0)}</span>
      <span className="whitespace-nowrap pt-[2px] text-[12px] leading-none text-white/60">Lifetime Payouts</span>
    </button>
    <LifetimePayoutsDrawer open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** User menu for the signed-in trader (dashboard + terminal): real name / avatar, Sign out. */
export function SignedInUserMenu() {
  const { data: me, isError } = useMe();
  const signOut = useSignOut();
  if (isError)
    return (
      <Link href="/login" className="flex h-[41px] items-center border-[0.57px] border-white/[0.13] bg-white/[0.03] px-[14px] text-[14px] text-white hover:bg-white/[0.06]">
        Sign in
      </Link>
    );
  if (!me) return null;
  return (
    <UserMenu
      user={{ name: displayName(me.user), avatar: me.user.avatar ?? DEFAULT_AVATAR, subtitle: me.user.email }}
      onSignOut={() => signOut()}
      profileHref={`${TRADER_BASE}/settings`}
    />
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname();
  const header = TRADER_PAGE_HEADERS[pathname] ?? TRADER_PAGE_HEADERS[TRADER_BASE];

  return (
    <header className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <button
          type="button"
          onClick={onMenu}
          aria-label="Open menu"
          className="mt-[6px] flex h-[34px] w-[34px] shrink-0 items-center justify-center border-[0.57px] border-white/[0.13] bg-white/[0.03] text-white/70 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-[28px] font-normal leading-[35px] tracking-[-0.7px] text-white sm:text-[35px]">{header.title}</h1>
          <p className="mt-[8px] text-[14px] leading-[1.3] text-white/50 max-sm:hidden">{header.subtitle}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-[9px]">
        <LifetimePayoutsPill />
        <Notifications />
        <SignedInUserMenu />
      </div>
    </header>
  );
}

/** Sidebar (256px, drawer below lg) + content column; same frame and fixed background glow as the affiliate dashboard. */
export function TraderShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  useRequireSignIn();

  return (
    <div className="relative flex min-h-screen bg-ink">
      <TraderSidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="relative min-w-0 flex-1 px-4 pb-[46px] pt-6 sm:px-6 lg:pl-[36px] lg:pr-[38px] lg:pt-[37px]">
        <div aria-hidden className="pointer-events-none fixed inset-y-0 left-0 right-0 overflow-hidden lg:left-[256px]">
          {/* Figma glow rebuilt in CSS (no image): warm light at the top-left of the content, fading into #0F0F0F. */}
          {/* Starts at the content's left edge (behind the page title) and fades out by the top of the first cards. */}
          <div className="h-[260px] w-full bg-[radial-gradient(ellipse_48%_100%_at_6%_0%,rgba(255,247,228,0.24)_0%,rgba(255,247,228,0.11)_40%,rgba(255,247,228,0)_100%)]" />
        </div>
        <div className="relative mx-auto max-w-[1110px]">
          <Topbar onMenu={() => setMenuOpen(true)} />
          {children}
        </div>
      </div>
    </div>
  );
}
