"use client";

import type { ReactNode } from "react";
import { Panel, PanelTitle } from "@/components/affiliate-dashboard/Panel";
import { useAccounts } from "./traderApi";

/**
 * Shows `children` only when the trader has at least one trading account; otherwise an empty panel,
 * so a new trader never sees sample numbers as if they were theirs.
 * shortcut: with accounts, PnL / lifetime stats still render their sample data; wire them to
 * /trading/accounts/:id/performance once a real account exists to test against.
 */
export function AccountsGate({ title, children }: { title: string; children: ReactNode }) {
  const { data: accounts, isLoading } = useAccounts();
  if (!isLoading && accounts && accounts.length > 0) return <>{children}</>;
  return (
    <Panel className="px-[16px] pb-[16px] pt-[16.7px]">
      <PanelTitle>{title}</PanelTitle>
      <p className="py-[40px] text-center text-[12px] text-white/50">
        {isLoading ? "Loading…" : "Nothing to show yet. Your stats appear here once you trade your first account."}
      </p>
    </Panel>
  );
}
