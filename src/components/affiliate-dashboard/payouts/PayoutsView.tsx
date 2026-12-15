"use client";

import { errorText } from "@/components/terminal/tradingApi";
import { usePayoutSummary } from "../affiliateApi";
import { Panel, PanelNote } from "../Panel";
import { PayoutHistory } from "./PayoutHistory";
import { WithdrawCard } from "./WithdrawCard";

/** Payouts page body: GET /affiliates/payouts/summary (card) + /affiliates/payouts (history). */
export function PayoutsView() {
  const { data, error } = usePayoutSummary();

  return (
    // Laptop: history left, withdraw card right (Figma). Smaller screens: card first (main action).
    <div className="mt-[37px] grid gap-[16px] xl:grid-cols-[minmax(0,1fr)_470px]">
      <div className="xl:order-2">
        {data ? (
          <WithdrawCard summary={data} />
        ) : (
          <Panel>{error ? <PanelNote error>{errorText(error)}</PanelNote> : <PanelNote>Loading…</PanelNote>}</Panel>
        )}
      </div>
      <div className="min-w-0 xl:order-1">
        <PayoutHistory />
      </div>
    </div>
  );
}
