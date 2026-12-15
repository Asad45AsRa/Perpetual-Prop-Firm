import type { Metadata } from "next";
import { CertificatesGrid } from "@/components/affiliate-dashboard/certificates/CertificateCard";

export const metadata: Metadata = { title: "Certificates" };

export default function AffiliateCertificatesPage() {
  return <CertificatesGrid />;
}
