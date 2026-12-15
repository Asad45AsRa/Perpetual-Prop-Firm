import type { Metadata } from "next";
import { CommissionStats } from "@/components/affiliate-dashboard/StatCards";
import { CommissionLevels } from "@/components/affiliate-dashboard/commissions/CommissionLevels";

export const metadata: Metadata = { title: "Commissions" };

export default function AffiliateCommissionsPage() {
  return (
    <div className="mt-[37px] flex flex-col gap-[16px]">
      <CommissionStats />
      <CommissionLevels />
    </div>
  );
}
