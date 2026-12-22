"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Monitor } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CAPPED_SCROLL, useCapToRows } from "@/lib/useCapToRows";
import { useSignOut } from "@/components/trader-dashboard/traderApi";
import { ConfirmActions, Modal } from "../Modal";
import { StatusChip } from "../Panel";

type Dialog = "all" | "this" | null;

type Session = { id: string; device: string; lastActiveAt: string; current: boolean };

const lastActive = (iso: string) =>
  `Last active ${new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;

export function ActiveDevices() {
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const signOut = useSignOut();
  // Signed-in devices of this account (GET /auth/sessions), most recent first.
  const { data: sessions = [], isLoading } = useQuery({ queryKey: ["sessions"], queryFn: () => api<Session[]>("/auth/sessions") });
  // Three devices in view, the rest scroll
  const list = useCapToRows<HTMLUListElement>(3, sessions.length);

  // Both end this browser's session too, so they go back to sign-in.
  const confirm = () => signOut(dialog === "all" ? "/auth/logout-all" : "/auth/logout");

  return (
    <div className="border-t-[0.7px] border-white/[0.13] px-[16px] pb-[20px] pt-[18px]">
      <h3 className="text-[14px] font-normal leading-normal text-white">Active Devices</h3>

      <div className="mt-[16px] flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 max-w-[420px]">
          <p className="text-[13px] leading-[1.3] text-white">Manage logged-in devices</p>
          <p className="mt-[4px] text-[12px] leading-[1.4] text-white/50">
            Review the devices currently connected to your account and keep your account secure.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDialog("all")}
          className="text-[12px] leading-normal text-[#E5484D] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:underline"
        >
          Sign out of all
        </button>
      </div>

      <ul ref={list.ref} style={list.style} aria-label="Signed-in devices" className={cn("mt-[16px] flex flex-col gap-[10px]", list.scrolls && CAPPED_SCROLL)}>
        {sessions.map((d) => (
          <li key={d.id} className="flex items-center gap-[12px]">
            <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center border-[0.57px] border-white/[0.06] bg-white/[0.06]">
              <Monitor aria-hidden className="h-[16px] w-[16px] text-white/70" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] leading-[1.3] text-white">{d.device}</p>
              <StatusChip tone={d.current ? "green" : "muted"} className="mt-[4px] py-[2px] text-[11px] leading-normal">
                {d.current ? "This device" : lastActive(d.lastActiveAt)}
              </StatusChip>
            </div>
          </li>
        ))}
        {isLoading && <li className="text-[12px] text-white/50">Loading devices…</li>}
      </ul>

      <button
        type="button"
        onClick={() => setDialog("this")}
        className="mt-[22px] h-[41px] w-full bg-[#C71919]/20 text-[14px] text-[#E5484D] transition-colors hover:bg-[#C71919]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
      >
        Sign out of this device
      </button>

      <Modal
        open={dialog === "all"}
        onClose={close}
        title="Sign Out Of All Devices?"
        description="You’ll be signed out everywhere, including this device. You’ll need to sign in again on each device."
      >
        <ConfirmActions onCancel={close} onConfirm={confirm} confirmLabel="Sign out all devices" />
      </Modal>
      <Modal
        open={dialog === "this"}
        onClose={close}
        title="Sign Out Of This Device?"
        description="You’ll be signed out on this device only. Your other sessions stay active."
      >
        <ConfirmActions onCancel={close} onConfirm={confirm} confirmLabel="Sign out" />
      </Modal>
    </div>
  );
}
