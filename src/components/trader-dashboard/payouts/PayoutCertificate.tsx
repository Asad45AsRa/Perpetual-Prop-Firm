"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { formatUsd } from "@/components/affiliate-dashboard/data";
import { SCALE, day, loadBg, loadFlame, money, toBlob } from "@/components/terminal/ShareTradeDialog";
import { Dialog } from "@/components/terminal/ui";
import { useMyPayouts } from "../performanceData";
import { displayName, useMe } from "../traderApi";

type CertData = { total: number; count: number; last: string | null; name: string };

/** Lifetime payouts of the signed-in trader: paid (CONFIRMED) payouts only, as the topbar pill counts them. */
function useCertData(): CertData {
  const { data: rows } = useMyPayouts();
  const { data: me } = useMe();
  const paid = (rows ?? []).filter((p) => p.status === "CONFIRMED");
  const last = paid.reduce<string | null>((m, p) => (!m || p.createdAt > m ? p.createdAt : m), null);
  return { total: paid.reduce((s, p) => s + Number(p.amount), 0), count: paid.length, last, name: me ? displayName(me.user) : "Trader" };
}

const W = 596;
const H = 336;

/** Lifetime payout certificate, drawn like the P&L card (same background, flame and type) so the PNG matches the preview. */
async function drawCertificate(canvas: HTMLCanvasElement, d: CertData) {
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  const font = getComputedStyle(document.body).fontFamily;
  await document.fonts.ready;
  const [bg, flame] = await Promise.all([loadBg(), loadFlame()]);

  ctx.fillStyle = "#0F0F0F";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bg, 0, 0, W, H);
  const R = W - 30;
  const flameW = 220;
  const flameX = R - flameW;
  ctx.drawImage(flame, flameX, 80, flameW, (flameW * 672) / 704);

  const text = (str: string, x: number, y: number, size: number, color: string | CanvasGradient, align: CanvasTextAlign = "left") => {
    ctx.font = `${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
    return ctx.measureText(str).width;
  };

  // Top right: tag with a gold bar, then the issue date
  ctx.font = `9px ${font}`;
  const tag = `Lifetime payouts · ${d.name}`.toUpperCase();
  const tagW = ctx.measureText(tag).width + 10;
  ctx.fillStyle = "rgba(153,128,74,0.2)";
  ctx.fillRect(R - tagW - 2, 23, tagW + 2, 20);
  ctx.fillStyle = "#99804A";
  ctx.fillRect(R - tagW - 3, 23, 1.5, 20);
  text(tag, R - 5, 37, 9, "#FFFFFF", "right");
  text(`ISSUED ${day(new Date().toISOString())}`, R, 57, 9, "rgba(255,255,255,0.4)", "right");

  // Title + "Certified" chip
  const top = 101;
  const titleW = text("Total Paid Out", 29, top, 16, "#FFFFFF");
  ctx.font = `7px ${font}`;
  const chip = "CERTIFIED";
  const chipW = ctx.measureText(chip).width + 14;
  ctx.fillStyle = "rgba(153,128,74,0.2)";
  ctx.fillRect(29 + titleW + 8, top - 12, chipW, 15);
  text(chip, 29 + titleW + 8 + chipW / 2, top - 2, 7, "#C9B27A", "center");

  // Headline: lifetime total in the gold gradient, shrunk to stay left of the flame
  const big = money(d.total);
  let size = 80;
  ctx.font = `${size}px ${font}`;
  while (ctx.measureText(big).width > flameX - 36 && size > 24) ctx.font = `${--size}px ${font}`;
  const gold = ctx.createLinearGradient(26, top + 40, 26 + ctx.measureText(big).width, top + 100);
  gold.addColorStop(0, "#FFFFFF");
  gold.addColorStop(0.45, "#F1E8D0");
  gold.addColorStop(1, "#C9B27A");
  text(big, 26, top + 100, size, gold);

  // Footer: Payouts / Last payout / Trader, site on the right
  const lineY = H - 66;
  const cols: [string, string][] = [
    ["Payouts", String(d.count)],
    ["Last payout", d.last ? day(d.last) : "—"],
    ["Trader", d.name],
  ];
  let x = 29;
  cols.forEach(([label, value], i) => {
    const w = Math.max(text(label, x, lineY + 22, 8, "rgba(255,255,255,0.5)"), text(value, x, lineY + 37, 9.5, "#FFFFFF"));
    if (i < cols.length - 1) {
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fillRect(x + w + 11, lineY + 15, 0.5, 24);
    }
    x += w + 22;
  });
  text("perpeye.xyz", R, lineY + 37, 9, "#FFFFFF", "right");
}

/** Figma "Lifetime Payouts": total, certificate preview, Download / Copy PNG. Used by the drawer and the mobile page. */
export function PayoutCertificate() {
  const data = useCertData();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const { total, count, last, name } = data;

  useEffect(() => {
    if (canvas.current) void drawCertificate(canvas.current, { total, count, last, name });
  }, [total, count, last, name]);

  const download = async () => {
    if (!canvas.current) return;
    const url = URL.createObjectURL(await toBlob(canvas.current));
    const a = document.createElement("a");
    a.href = url;
    a.download = `perpeye-lifetime-payouts-${new Date().toISOString().slice(0, 10)}.png`;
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
    <div className="flex flex-col">
      <p className="text-[32px] leading-[1.2] text-[#C9B27A]">{formatUsd(total)}</p>
      <p className="mt-[6px] text-[12px] text-white/50">Total rewards paid to you by Perpeye</p>
      <div className="mt-[16px] border-t-[0.7px] border-white/[0.1] pt-[16px]">
        <canvas ref={canvas} aria-label="Lifetime payout certificate preview" className="h-auto w-full" />
      </div>
      <div className="mt-[14px] flex flex-col gap-[8px]">
        {note && <p role="status" className="text-[12px] text-white/60">{note}</p>}
        <button type="button" onClick={() => void download()} className="flex h-[40px] items-center justify-center bg-[linear-gradient(90deg,#FFFFFF_6.863%,#99804A_88.235%)] text-[13px] text-ink transition-opacity hover:opacity-90">
          Download PNG
        </button>
        <button type="button" onClick={() => void copy()} className="flex h-[40px] items-center justify-center bg-white/[0.06] text-[13px] text-white hover:bg-white/10">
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
      className="m-0 ml-auto h-dvh max-h-none w-[360px] max-w-[calc(100%-32px)] overflow-y-auto border-y-0 border-r-0 border-l-white/[0.08] [background:#0A0A0A] backdrop:bg-black/70"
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
