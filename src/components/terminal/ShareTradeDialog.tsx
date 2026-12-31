"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNum, getMarketLogo, shortSym } from "./data";
import { Dialog } from "./ui";

/**
 * What the card shows: one fill (a closing fill carries the realized P&L; entry is derived from it), or an open position
 * (`open` set: price = entry, side = the opening side, figures are the unrealized P&L at the mark and its return on margin).
 */
export type ShareTrade = {
  symbol: string;
  side: "BUY" | "SELL";
  price: number;
  size: number;
  fee: number;
  realizedPnl: number;
  createdAt: string;
  accountLabel: string;
  open?: { mark: number; unrealizedPnl: number; returnPct: number };
};

type Ratio = "16:9" | "1:1";
const SIZE: Record<Ratio, [number, number]> = { "16:9": [596, 336], "1:1": [420, 420] };
export const SCALE = 2; // exported PNG is 2x the design size
const GREEN = "#1CB75A";
const RED = "#E14040";

/** Card figures from a fill. A SELL that realizes P&L closed a long, a BUY closed a short; a fill without P&L opened a position. */
export function cardFigures(t: ShareTrade) {
  if (t.open) return { closing: false, posLong: t.side === "BUY", entry: t.price, exit: t.open.mark, net: t.open.unrealizedPnl, ret: t.open.returnPct };
  const closing = t.realizedPnl !== 0;
  const posLong = closing ? t.side === "SELL" : t.side === "BUY";
  const entry = closing ? (posLong ? t.price - t.realizedPnl / t.size : t.price + t.realizedPnl / t.size) : t.price;
  const net = t.realizedPnl - t.fee;
  const ret = entry > 0 && t.size > 0 ? (net / (entry * t.size)) * 100 : 0;
  return { closing, posLong, entry, exit: closing ? t.price : null, net, ret };
}

export const money = (n: number) => `${n < 0 ? "-" : ""}$${fmtNum(Math.abs(n))}`;
const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
export const day = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${String(d.getUTCDate()).padStart(2, "0")} ${d.getUTCFullYear()}`.toUpperCase();
};

const images = new Map<string, Promise<HTMLImageElement>>();
export const loadImage = (src: string) => {
  if (!images.has(src))
    images.set(
      src,
      new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = rej;
        img.src = src;
      }),
    );
  return images.get(src)!;
};
export const loadBg = () => loadImage("/images/pnl-card-bg.svg");

// Market logo for the card. Loaded with CORS so the canvas can still be exported: a host without CORS headers
// (the Hyperliquid CDN) fails here and the next URL is tried. null = no logo loaded (a lettered badge is drawn).
const logos = new Map<string, Promise<HTMLImageElement | null>>();
const loadCors = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
const loadLogo = (symbol: string) => {
  if (!logos.has(symbol)) {
    const known = getMarketLogo(symbol);
    const urls = [known?.icon, ...(known?.fallbacks ?? []), `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/svg/color/${shortSym(symbol).toLowerCase()}.svg`].filter(
      (u, i, all): u is string => !!u && all.indexOf(u) === i,
    );
    logos.set(
      symbol,
      urls.reduce<Promise<HTMLImageElement | null>>((prev, url) => prev.then((img) => img ?? loadCors(url).catch(() => null)), Promise.resolve(null)),
    );
  }
  return logos.get(symbol)!;
};
// Figma "PNL Certificate": the gold flame on the right (704 x 672 export)
export const loadFlame = () => loadImage("/images/pnl-card-flame.svg");

async function drawCard(canvas: HTMLCanvasElement, t: ShareTrade, ratio: Ratio, showPct: boolean) {
  const [W, H] = SIZE[ratio];
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  const font = getComputedStyle(document.body).fontFamily;
  await document.fonts.ready;
  const [bg, flame, logo] = await Promise.all([loadBg(), loadFlame(), loadLogo(t.symbol)]);

  // Background (rays + logo) from the Figma export, scaled to cover, anchored top-left so the logo stays put
  ctx.fillStyle = "#0F0F0F";
  ctx.fillRect(0, 0, W, H);
  const s = Math.max(W / 596, H / 336);
  ctx.drawImage(bg, 0, 0, 596 * s, 336 * s);

  const f = cardFigures(t);
  const up = f.net >= 0;
  const R = W - 30;
  // Flame: right half under the date (16:9), smaller in the top-right corner (1:1)
  const flameW = ratio === "1:1" ? 120 : 220;
  const flameH = (flameW * 672) / 704;
  const flameX = R - flameW;
  ctx.drawImage(flame, flameX, ratio === "1:1" ? 62 : 80, flameW, flameH);
  const text = (str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left") => {
    ctx.font = `${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
    return ctx.measureText(str).width;
  };

  // Top right: account tag with a gold bar, then the date
  ctx.font = `9px ${font}`;
  const tag = `${t.accountLabel} · ${shortSym(t.symbol)}-USD`.toUpperCase();
  const tagW = ctx.measureText(tag).width + 10;
  ctx.fillStyle = "rgba(153,128,74,0.2)";
  ctx.fillRect(R - tagW - 2, 23, tagW + 2, 20);
  ctx.fillStyle = "#99804A";
  ctx.fillRect(R - tagW - 3, 23, 1.5, 20);
  text(tag, R - 5, 37, 9, "#FFFFFF", "right");
  text(`${f.closing ? "CLOSED" : "OPENED"} ${day(t.createdAt)}`, R, 57, 9, "rgba(255,255,255,0.4)", "right");

  // Market + side tag
  const top = ratio === "1:1" ? 130 : 101;
  // Coin logo before the market name (Figma), or a gold lettered badge when no logo loads
  const logoSize = 16;
  const logoY = top - 13;
  if (logo) ctx.drawImage(logo, 29, logoY, logoSize, logoSize);
  else {
    ctx.fillStyle = "rgba(153,128,74,0.35)";
    ctx.beginPath();
    ctx.arc(29 + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    ctx.fill();
    text(shortSym(t.symbol).slice(0, 1), 29 + logoSize / 2, logoY + 11.5, 8, "#FFFFFF", "center");
  }
  const symX = 29 + logoSize + 6;
  const symW = text(`${shortSym(t.symbol)}-USD`, symX, top, 16, "#FFFFFF") + logoSize + 6;
  ctx.font = `7px ${font}`;
  const side = f.posLong ? "LONG" : "SHORT";
  const sideW = ctx.measureText(side).width + 14;
  ctx.fillStyle = f.posLong ? "rgba(28,183,90,0.15)" : "rgba(225,64,64,0.15)";
  ctx.fillRect(29 + symW + 8, top - 12, sideW, 15);
  text(side, 29 + symW + 8 + sideW / 2, top - 2, 7, f.posLong ? GREEN : RED, "center");

  // Headline figure, shrunk to fit the width
  const big = showPct ? pct(f.ret) : money(f.net);
  let size = ratio === "1:1" ? 70 : 80;
  ctx.font = `${size}px ${font}`;
  // 16:9 keeps the figure left of the flame; 1:1 has it below the flame, full width
  const maxW = ratio === "1:1" ? W - 58 : flameX - 36;
  while (ctx.measureText(big).width > maxW && size > 24) ctx.font = `${--size}px ${font}`;
  text(big, 26, top + 100, size, up ? GREEN : RED);

  // Footer: Return / Entry / Exit, site on the right
  const lineY = H - 66;
  const cols: [string, string, string][] = [
    ["Return", pct(f.ret), up ? GREEN : RED],
    ["Entry price", money(f.entry), "#FFFFFF"],
    [t.open ? "Mark price" : "Exit price", f.exit === null ? "—" : money(f.exit), "#FFFFFF"],
  ];
  let x = 29;
  cols.forEach(([label, value, color], i) => {
    const w = Math.max(text(label, x, lineY + 22, 8, "rgba(255,255,255,0.5)"), text(value, x, lineY + 37, 9.5, color));
    if (i < cols.length - 1) {
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fillRect(x + w + 11, lineY + 15, 0.5, 24);
    }
    x += w + 22;
  });
  text("perpeye.xyz", R, lineY + 37, 9, "#FFFFFF", "right");
}

export const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("PNG export failed"))), "image/png"));

export function ShareTradeDialog({ trade, onClose }: { trade: ShareTrade | null; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState<Ratio>("16:9");
  const [showPct, setShowPct] = useState(true);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (trade && canvas.current) void drawCard(canvas.current, trade, ratio, showPct);
  }, [trade, ratio, showPct]);
  useEffect(() => setNote(null), [trade, ratio, showPct]);

  const download = async () => {
    if (!canvas.current || !trade) return;
    const url = URL.createObjectURL(await toBlob(canvas.current));
    const a = document.createElement("a");
    a.href = url;
    a.download = `perpeye-${shortSym(trade.symbol).toLowerCase()}-${trade.createdAt.slice(0, 10)}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const copy = async () => {
    if (!canvas.current) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": toBlob(canvas.current) })]);
      setNote("Copied to clipboard");
    } catch {
      setNote("Copy is not allowed in this browser. Use Download PNG.");
    }
  };

  const f = trade ? cardFigures(trade) : null;
  return (
    <Dialog open={!!trade} onClose={onClose} label="Share this trade"
      // Outside the terminal (dashboard): solid black panel, no border, darker backdrop. The terminal keeps its themed popup.
      className="max-w-[920px] [html:not(.terminal-theme)_&]:border-0 [html:not(.terminal-theme)_&]:[background:#0A0A0A] [html:not(.terminal-theme)_&]:backdrop:bg-black/90"
    >
      {trade && f && (
        <div className="flex flex-col md:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-[14px] bg-black/20 p-[20px]">
            <div role="radiogroup" aria-label="Card shape" className="flex w-fit bg-gold-accent/15 p-[3px]">
              {(["16:9", "1:1"] as Ratio[]).map((r) => (
                <button key={r} type="button" role="radio" aria-checked={ratio === r} onClick={() => setRatio(r)} className={cn("h-[26px] px-[10px] text-[12px] transition-colors", ratio === r ? "bg-black/30 text-white" : "text-white/40 hover:text-white/70")}>
                  {r}
                </button>
              ))}
            </div>
            <div className="flex flex-1 items-center justify-center">
              <canvas ref={canvas} aria-label="Trade card preview" className={cn("h-auto max-w-full", ratio === "1:1" ? "w-[400px]" : "w-full")} />
            </div>
          </div>
          <div className="flex w-full shrink-0 flex-col p-[20px] md:w-[300px]">
            <div className="flex items-start justify-between gap-[12px]">
              <div>
                <h2 className="text-[18px] text-white">Share This Trade</h2>
                <p className="mt-[6px] text-[11px] uppercase text-white/50">
                  {trade.accountLabel} · {shortSym(trade.symbol)}-USD
                  <br />
                  {f.closing ? "Closed" : "Opened"} {day(trade.createdAt)}
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="flex h-[32px] w-[32px] shrink-0 items-center justify-center bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white">
                <X aria-hidden className="h-[16px] w-[16px]" />
              </button>
            </div>
            <div className="mt-[24px]">
              <p className="text-[12px] text-white/50">Display</p>
              <div role="radiogroup" aria-label="Figure on the card" className="mt-[8px] grid grid-cols-2 border border-white/10 p-[3px]">
                {([
                  [true, "Return %"],
                  [false, "P&L $"],
                ] as const).map(([v, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={showPct === v} onClick={() => setShowPct(v)} className={cn("h-[34px] text-[13px] transition-colors", showPct === v ? "bg-gold-accent/20 text-white" : "text-white/50 hover:text-white")}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-auto flex flex-col gap-[8px] pt-[32px]">
              {note && <p role="status" className="text-[12px] text-white/60">{note}</p>}
              <button type="button" onClick={() => void download()} className="flex h-[40px] items-center justify-center bg-[linear-gradient(90deg,#FFFFFF_6.863%,rgb(var(--accent,153_128_74))_88.235%)] text-[13px] text-ink transition-opacity hover:opacity-90">
                Download PNG
              </button>
              <button type="button" onClick={() => void copy()} className="flex h-[40px] items-center justify-center bg-white/[0.06] text-[13px] text-white hover:bg-white/10">
                Copy PNG
              </button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
