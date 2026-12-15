import type { Metadata } from "next";
import { GiveawaysGrid } from "@/components/affiliate-dashboard/giveaways/GiveawayCard";

export const metadata: Metadata = { title: "Giveaways" };

export default function AffiliateGiveawaysPage() {
  return <GiveawaysGrid />;
}
