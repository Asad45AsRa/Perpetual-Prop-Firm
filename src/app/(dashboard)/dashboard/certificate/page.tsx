import type { Metadata } from "next";
import { PayoutCertificate } from "@/components/trader-dashboard/payouts/PayoutCertificate";

export const metadata: Metadata = { title: "Lifetime Payouts" };

/** Phones: the lifetime payout certificate as a page (desktop opens it as a drawer from the topbar pill). */
export default function PayoutCertificatePage() {
  return (
    <section className="mt-[24px] max-w-[560px] border-[0.7px] border-white/[0.13] bg-[#0A0A0A] p-[16px] sm:p-[20px]">
      <PayoutCertificate />
    </section>
  );
}
