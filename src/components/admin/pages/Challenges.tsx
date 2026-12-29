"use client";

import { STAGE } from "../constants";
import { ResourcePage, type PageConfig, type Row } from "../ResourcePage";
import type { AdminPage } from "../types";

// Every challenge that a trader paid for. The payment alone does NOT create the trading account:
// staff issue it here, so nothing reaches a trader without a person's decision.
//   List:   GET  /admin/challenges
//   Issue:  POST /admin/challenges/:id/issue        { reason }   (creates the trading account of the purchase)
//   Funded: POST /admin/challenges/:id/mark-funded  { reason }   (works for an active, locked or breached challenge account)
// The row id is the purchase id; `accountId` stays empty until the account is issued.
const awaiting = (r: Row) => r.status === "awaiting issuance";
// A challenge account can be moved to the funded stage at any time, also after a breach (it has no funded account yet)
const canMarkFunded = (r: Row) => Boolean(r.accountId) && r.stage === STAGE.challenge && !r.fundedAccountId;

const config: PageConfig = {
  pageKey: "challenges",
  resource: "challenges",
  readOnly: true,
  columns: [
    { key: "id", label: "Purchase" },
    { key: "traderName", label: "Trader" },
    { key: "email", label: "Email", hidden: true },
    { key: "plan", label: "Plan" },
    { key: "capital", label: "Account size", format: "money" },
    { key: "amount", label: "Paid", format: "money" },
    { key: "payment", label: "Payment", format: "status" },
    { key: "status", label: "Account", format: "status" },
    { key: "stage", label: "Stage" },
    { key: "accountId", label: "Account ID", format: "account" },
    { key: "fundedAccountId", label: "Funded account", hidden: true },
    { key: "paidAt", label: "Paid on", format: "ago" },
  ],
  primary: { label: "Export challenges", kind: "export" },
  filters: [{ key: "status", label: "Account" }, { key: "stage", label: "Stage" }, { key: "plan", label: "Plan" }],
  views: [
    { label: "Awaiting issuance", filters: { status: "awaiting issuance" } },
    { label: "Breached", filters: { status: "breached" } },
    { label: "Funded stage", filters: { stage: STAGE.funded } },
  ],
  defaultSort: { key: "paidAt", order: "desc" },
  dateKey: "paidAt",
  actions: [
    { label: "Issue account", action: "issue", reason: true, tone: "success", success: "Account issued.", show: awaiting },
    { label: "Mark funded", action: "mark-funded", reason: true, tone: "success", permission: "account.override", success: "Account moved to the funded stage.", show: canMarkFunded },
  ],
  detailTitle: (r) => `${r.id} · ${r.traderName}`,
  detail: [{ label: "Overview", kind: "fields" }, { label: "History", kind: "timeline" }],
  exportName: "challenges",
  emptyText: "No paid challenges yet.",
};

function Challenges() {
  return <ResourcePage config={config} />;
}

export const page: AdminPage = { key: "challenges", label: "Challenges", group: "Traders & trading", component: Challenges };