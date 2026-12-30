"use client";

import { ResourcePage, type PageConfig } from "../ResourcePage";
import type { AdminPage } from "../types";

// Only the four checkout products: Elite, Breeze, Instant and Capital Your Way. They are edited here, never added or deleted.
// Every field is optional: change only what you need (empty or 0 keeps the current value). A change raises "Rules version" and
// applies to NEW purchases only.
//
// List: GET /admin/plans   Edit: PATCH /admin/plans/:id
const config: PageConfig = {
  pageKey: "plans",
  resource: "plans",
  allowCreate: false,
  allowDelete: false,
  columns: [
    { key: "name", label: "Plan" },
    { key: "planType", label: "Type", format: "status" },
    { key: "multiplier", label: "Multiplier", format: "multiplier" },
    { key: "maxAccountSize", label: "Max account size", format: "money" },
    { key: "challengeRequired", label: "Challenge phase", format: "status" },
    { key: "profitTarget", label: "Profit target", format: "percent" },
    { key: "dailyLoss", label: "Daily loss", format: "percent" },
    { key: "maxLoss", label: "Max drawdown", format: "percent" },
    { key: "profitSplit", label: "Profit split", format: "percent" },
    { key: "planVersion", label: "Rules version", format: "number" },
    { key: "status", label: "Status", format: "status" },
    { key: "multiplierMin", label: "Lowest multiplier", format: "multiplier", hidden: true },
    { key: "multiplierMax", label: "Highest multiplier", format: "multiplier", hidden: true },
    { key: "maxLeverage", label: "Max leverage", format: "multiplier", hidden: true },
    { key: "maxExposurePct", label: "Max exposure", format: "percent", hidden: true },
  ],
  primary: { label: "Add Plan", kind: "create" }, // not shown: allowCreate is false
  fields: [
    { key: "name", label: "Plan name" },
    { key: "multiplier", label: "Multiplier (x)", type: "number", help: "Account size = payment x multiplier. Capital Your Way: the multiplier of the default choices." },
    { key: "multiplierMin", label: "Lowest multiplier (x)", type: "number", help: "Capital Your Way only." },
    { key: "multiplierMax", label: "Highest multiplier (x)", type: "number", help: "Capital Your Way only." },
    { key: "maxAccountSize", label: "Max account size ($)", type: "number", help: "A trader cannot buy an account larger than this." },
    { key: "profitTarget", label: "Profit target (%)", type: "number", help: "Not used by Instant. Capital Your Way: the trader chooses." },
    { key: "dailyLoss", label: "Daily loss limit (%)", type: "number", help: "Capital Your Way: the trader chooses." },
    { key: "maxLoss", label: "Maximum drawdown (%)", type: "number", help: "Capital Your Way: the trader chooses." },
    { key: "profitSplit", label: "Profit split (%)", type: "number", help: "Capital Your Way: the trader chooses." },
    { key: "maxLeverage", label: "Maximum leverage", type: "number" },
    { key: "maxExposurePct", label: "Max exposure (% of equity)", type: "number" },
    { key: "status", label: "Status", type: "select", options: ["active", "disabled"], help: "Disabled plans are hidden from checkout. Existing accounts are not touched." },
  ],
  filters: [{ key: "status", label: "Status" }, { key: "planType", label: "Type" }],
  detail: [
    { label: "Overview", kind: "fields" },
    { label: "Impact of changes", kind: "checks", path: (r) => `/admin/plans/${encodeURIComponent(String(r.id))}/impact` },
    {
      label: "Change history", kind: "list", resource: "audit-logs",
      path: (r) => `/admin/audit-logs?target=${encodeURIComponent(String(r.id))}&pageSize=30`,
      columns: [{ key: "action", label: "Change" }, { key: "actor", label: "By" }, { key: "createdAt", label: "When", format: "ago" }],
    },
  ],
  detailTitle: (r) => `${r.name} plan`,
  exportName: "plans",
  emptyText: "No plans.",
};

function ChallengePlans() {
  return <ResourcePage config={config} />;
}

export const page: AdminPage = { key: "plans", label: "Challenge Plans", group: "Finance & sales", component: ChallengePlans };