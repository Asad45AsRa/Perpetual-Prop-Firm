"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import QRCode from "qrcode";
import { formatUsd } from "@/components/affiliate-dashboard/data";
import { SCALE, loadImage, money, toBlob } from "@/components/terminal/ShareTradeDialog";
import { Dialog } from "@/components/terminal/ui";
import { useMyPayouts } from "../performanceData";
import { displayName, useMe } from "../traderApi";

type CertData = { total: number; last: string | null };

/** Lifetime payouts of the signed-in trader: paid (CONFIRMED) payouts only, as the topbar pill counts them. */
function useCertData(): CertData {
  const { data: rows } = useMyPayouts();
  const paid = (rows ?? []).filter((p) => p.status === "CONFIRMED");
  const last = paid.reduce<string | null>((m, p) => (!m || p.updatedAt > m ? p.updatedAt : m), null);
  return { total: paid.reduce((s, p) => s + Number(p.amount), 0), last };
}

const W = 596;
const H = 336;

/** Figma "Lifetime Payouts": total, certificate preview, Download / Copy PNG. Used by the drawer and the mobile page. */
export function PayoutCertificate() {
  const { total, last } = useCertData();
  const { data: me } = useMe();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const empty = total <= 0;
  const name = me ? displayName(me.user) : "Trader";
  const avatar = me?.user.avatar ?? null;

  useEffect(() => {
    // Issued = the latest paid payout, so the PNG stays the same until the next payout
    const cert: PayoutCert = { id: "lifetime", amount: total, accountLabel: "", issued: last ?? new Date().toISOString(), txHash: null, network: "" };
    if (canvas.current) void drawPayoutCertificate(canvas.current, cert, { name, avatar, joined: null }, true);
  }, [total, last, name, avatar]);

  const download = async () => {
    if (!canvas.current || empty) return;
    const url = URL.createObjectURL(await toBlob(canvas.current));
    const a = document.createElement("a");
    a.href = url;
    a.download = `perpeye-lifetime-payouts-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const copy = async () => {
    if (!canvas.current || empty) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": toBlob(canvas.current) })]);
      setNote("Certificate copied to the clipboard.");
    } catch {
      setNote("Copying images is not supported here. Use Download PNG instead.");
    }
  };

  return (
    <div className="flex flex-col">
      <p className="text-[32px] leading-[1.2] text-[#C9B27A]">{formatUsd(total)}</p>
      <p className="mt-[6px] text-[12px] text-white/50">Total rewards paid to you by Perpeye</p>
      <div className="mt-[16px] border-t-[0.7px] border-white/[0.1] pt-[16px]">
        <canvas ref={canvas} aria-label="Lifetime payout certificate preview" className="h-auto w-full" />
      </div>
      <div className="mt-[14px] flex flex-col gap-[8px]">
        {/* No paid payout yet: nothing worth saving, so both buttons stay off */}
        {empty ? (
          <p role="status" className="border-l-[1.5px] border-gold-accent bg-gold-accent/10 px-[10px] py-[8px] text-[12px] leading-[1.4] text-[#C9B27A]">
            Nothing to download yet. Your certificate unlocks with your first paid payout.
          </p>
        ) : (
          note && <p role="status" className="text-[12px] text-white/60">{note}</p>
        )}
        <button type="button" disabled={empty} onClick={() => void download()} className="flex h-[40px] items-center justify-center bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] text-[13px] text-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:opacity-40">
          Download PNG
        </button>
        <button type="button" disabled={empty} onClick={() => void copy()} className="flex h-[40px] items-center justify-center bg-white/[0.06] text-[13px] text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:text-white/40 disabled:hover:bg-white/[0.06]">
          Copy PNG
        </button>
      </div>
      <p className="mt-[28px] text-center text-[11px] text-white/40">Your certificate updates automatically after each new payout.</p>
    </div>
  );
}

/** Desktop: right-side drawer opened from the Lifetime Payouts pill. */
export function LifetimePayoutsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      label="Lifetime payouts"
      className="m-0 ml-auto h-dvh max-h-none w-[560px] max-w-[calc(100%-32px)] overflow-y-auto border-y-0 border-r-0 border-l-white/[0.08] [background:#0A0A0A] backdrop:bg-black/70"
    >
      <div className="p-[20px]">
        <div className="mb-[18px] flex items-center justify-between gap-[12px]">
          <h2 className="flex items-center gap-[9px] text-[15px] text-white">
            <Image src="/images/trader-dashboard/lifetime-payouts.svg" alt="" width={28} height={28} unoptimized className="h-[28px] w-[28px]" />
            Lifetime Payouts
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-[32px] w-[32px] shrink-0 items-center justify-center bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white">
            <X aria-hidden className="h-[16px] w-[16px]" />
          </button>
        </div>
        <PayoutCertificate />
      </div>
    </Dialog>
  );
}

/* ---------------- Single payout certificate (Figma "Payout Certificate") ---------------- */

/** One paid payout, as the certificate shows it. */
export type PayoutCert = { id: string; amount: number; accountLabel: string; issued: string; txHash: string | null; network: string };

type CertPerson = { name: string; avatar: string | null; joined: string | null };

/** "2026-10-26T…" -> "26/10/2026" (Figma date format on the certificate). */
const dmy = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
};

// QR target: the payout transaction on its network's explorer (the on-chain proof); the site when there is no hash yet
const EXPLORERS: Record<string, string> = {
  ARBITRUM: "https://arbiscan.io/tx/",
  ETHEREUM: "https://etherscan.io/tx/",
  ERC20: "https://etherscan.io/tx/",
  BASE: "https://basescan.org/tx/",
  POLYGON: "https://polygonscan.com/tx/",
  BSC: "https://bscscan.com/tx/",
  BEP20: "https://bscscan.com/tx/",
  OPTIMISM: "https://optimistic.etherscan.io/tx/",
  SOLANA: "https://solscan.io/tx/",
  TRON: "https://tronscan.org/#/transaction/",
  TRC20: "https://tronscan.org/#/transaction/",
};
const proofUrl = (c: PayoutCert) => {
  const base = EXPLORERS[c.network.toUpperCase().replace(/[^A-Z0-9]/g, "")];
  return c.txHash && base ? base + c.txHash : "https://perpeye.xyz";
};
const qrImage = async (url: string) => {
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, url, { margin: 1, width: 50 * SCALE, color: { dark: "#000000", light: "#FFFFFF" } });
  return qr;
};

/** lifetime = Figma "Lifetime Payout Certificate" (certificate of achievement, no account/tx); otherwise one payout. */
async function drawPayoutCertificate(canvas: HTMLCanvasElement, c: PayoutCert, who: CertPerson, lifetime = false) {
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  const font = getComputedStyle(document.body).fontFamily;
  await document.fonts.ready;
  const [bg, coin, signature, qr, avatar] = await Promise.all([
    loadImage("/images/payout-cert-bg.svg"),
    loadImage("/images/payout-cert-coin-art.png"),
    loadImage("/images/payout-cert-signature.svg"),
    qrImage(proofUrl(c)),
    who.avatar ? loadImage(who.avatar).catch(() => null) : Promise.resolve(null),
  ]);

  // Same layout as the emailed certificate (backend services/payout-certificate.ts): keep the two in step
  ctx.fillStyle = "#0F0F0F";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bg, 0, 0, W, H);
  // Full coin artwork (1106x890), rim centred at (434,197); "lighten" drops its black background into the certificate
  ctx.save();
  ctx.globalCompositeOperation = "lighten";
  ctx.drawImage(coin, 254, 61, 350, 281);
  ctx.restore();
  // Below the light strip the artwork is drawn as is, so the bottom-right corner stays black (Figma) instead of the background glow
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(420, H);
  ctx.lineTo(W, 276);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(coin, 254, 61, 350, 281);
  ctx.restore();

  const M = 18;
  const R = W - M;
  const text = (str: string, x: number, y: number, size: number, color: string | CanvasGradient, align: CanvasTextAlign = "left") => {
    ctx.font = `${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
    return ctx.measureText(str).width;
  };

  if (lifetime) {
    ctx.drawImage(qr, R - 46, 20, 46, 46);
    text("LIFETIME PAYOUTS", M, 81, 8, "#C9B27A");
    text("CERTIFICATE OF ACHIEVEMENT", M, 99.5, 17, "#FFFFFF");
  } else {
    // Top right: account tag with a gold bar, QR (on-chain proof) under it
    ctx.font = `6.5px ${font}`;
    const tagW = ctx.measureText(c.accountLabel).width + 10;
    const tagBg = ctx.createLinearGradient(R - tagW, 0, R, 0);
    tagBg.addColorStop(0, "rgba(153,128,74,0.3)");
    tagBg.addColorStop(1, "rgba(153,128,74,0)");
    ctx.fillStyle = tagBg;
    ctx.fillRect(R - tagW, 20, tagW, 12);
    ctx.fillStyle = "#99804A";
    ctx.fillRect(R - tagW, 20, 1, 12);
    text(c.accountLabel, R - 2, 28.5, 6.5, "#FFFFFF", "right");
    ctx.drawImage(qr, R - 46, 38, 46, 46);
    text("PAYOUT CERTIFICATE", M, 99.5, 17, "#FFFFFF");
  }

  // Amount: white fading to gold
  const big = money(c.amount);
  let size = 66;
  ctx.font = `${size}px ${font}`;
  while (ctx.measureText(big).width > 300 && size > 24) ctx.font = `${--size}px ${font}`;
  const gold = ctx.createLinearGradient(M, 0, M + ctx.measureText(big).width, 0);
  gold.addColorStop(0, "#FFFFFF");
  gold.addColorStop(0.35, "#FFFFFF");
  gold.addColorStop(1, "#99804A");
  text(big, M - 1, 173, size, gold);

  // Avatar + name
  const ay = 202.5;
  const d = 19;
  if (avatar) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(M + d / 2, ay + d / 2, d / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatar, M, ay, d, d);
    ctx.restore();
  }
  text(who.name.toUpperCase(), avatar ? M + d + 4 : M, 218, 18.5, "#FFFFFF");

  // Joined / Issued
  const cols: [string, string][] = lifetime ? [["ISSUED", dmy(c.issued)]] : [
    ["JOINED", who.joined ? dmy(who.joined) : "—"],
    ["ISSUED", dmy(c.issued)],
  ];
  let x = M;
  cols.forEach(([label, value], i) => {
    const w = Math.max(text(label, x, 245.5, 7, "rgba(255,255,255,0.5)"), text(value, x, 258, 9.5, "#FFFFFF"));
    if (i < cols.length - 1) {
      ctx.fillStyle = "rgba(255,255,255,0.15)";
      ctx.fillRect(x + w + 11, 240, 0.5, 18.5);
    }
    x += w + 22;
  });

  // Footer: on-chain proof (when the transaction hash is known), site on the right
  if (c.txHash) {
    ctx.font = `5.8px ${font}`;
    const chipW = ctx.measureText("VERIFY ON-CHAIN").width + 17;
    ctx.fillStyle = "rgba(28,183,90,0.12)";
    ctx.fillRect(M, 295.6, chipW, 10.7);
    ctx.fillStyle = "#1CB75A";
    ctx.fillRect(M, 295.6, 0.6, 10.7);
    ctx.beginPath();
    ctx.arc(M + 6, 301, 0.8, 0, Math.PI * 2);
    ctx.fill();
    text("VERIFY ON-CHAIN", M + 9.6, 303, 5.8, "#1CB75A");
    text(`TX ${c.txHash.slice(0, 6)}...${c.txHash.slice(-4)}`.toUpperCase(), M, 317, 6.5, "rgba(255,255,255,0.5)");
  }
  // Founder signature (lifetime: bottom left, signature only; single payout: over a thin line and its title)
  if (lifetime) ctx.drawImage(signature, M, 285, 60, (60 * 62) / 149);
  else {
    const sx = 90;
    const sw = 58.5;
    ctx.drawImage(signature, sx + 5, 285, 50, (50 * 62) / 149);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(sx, 306.3, sw, 0.5);
    text("FOUNDER & CEO", sx + sw / 2, 317, 6.5, "rgba(255,255,255,0.5)", "center");
  }
  text("perpeye.xyz", R, 319.5, 8, "#FFFFFF", "right");
}

/** Certificate of one paid payout: preview + Download / Copy PNG. Opened from the Payout History. */
export function PayoutCertificateDialog({ cert, onClose }: { cert: PayoutCert | null; onClose: () => void }) {
  const { data: me } = useMe();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const name = me ? displayName(me.user) : "Trader";
  const avatar = me?.user.avatar ?? null;
  const joined = me?.user.createdAt ?? null;

  useEffect(() => {
    setNote(null);
    if (cert && canvas.current) void drawPayoutCertificate(canvas.current, cert, { name, avatar, joined });
  }, [cert, name, avatar, joined]);

  const download = async () => {
    if (!canvas.current || !cert) return;
    const url = URL.createObjectURL(await toBlob(canvas.current));
    const a = document.createElement("a");
    a.href = url;
    a.download = `perpeye-payout-${dmy(cert.issued).replaceAll("/", "-")}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const copy = async () => {
    if (!canvas.current) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": toBlob(canvas.current) })]);
      setNote("Certificate copied to the clipboard.");
    } catch {
      setNote("Copying images is not supported here. Use Download PNG instead.");
    }
  };

  return (
    <Dialog open={!!cert} onClose={onClose} label="Payout certificate" className="max-w-[680px] border-0 [background:#0A0A0A] backdrop:bg-black/90">
      {cert && (
        <div className="p-[20px]">
          <div className="mb-[14px] flex items-center justify-between gap-[12px]">
            <h2 className="text-[18px] text-white">Payout Certificate</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="flex h-[32px] w-[32px] shrink-0 items-center justify-center bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white">
              <X aria-hidden className="h-[16px] w-[16px]" />
            </button>
          </div>
          <canvas ref={canvas} aria-label="Payout certificate preview" className="h-auto w-full" />
          {note && <p role="status" className="mt-[10px] text-[12px] text-white/60">{note}</p>}
          <div className="mt-[14px] grid gap-[8px] sm:grid-cols-2">
            <button type="button" onClick={() => void download()} className="flex h-[40px] items-center justify-center bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] text-[13px] text-ink transition-opacity hover:opacity-90">
              Download PNG
            </button>
            <button type="button" onClick={() => void copy()} className="flex h-[40px] items-center justify-center bg-white/[0.06] text-[13px] text-white hover:bg-white/10">
              Copy PNG
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
