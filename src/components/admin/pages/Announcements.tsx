"use client";

import { ResourcePage, type PageConfig } from "../ResourcePage";
import type { AdminPage } from "../types";

// Messages shown to traders. Write the text, pick who sees it, optionally schedule it, then publish.
// List: GET /admin/announcements   Create: POST /admin/announcements   Actions: POST /admin/announcements/:id/<publish|unpublish>
const config: PageConfig = {
  pageKey: "announcements",
  resource: "announcements",
  columns: [
    { key: "title", label: "Title" },
    { key: "audience", label: "Audience" },
    { key: "type", label: "Type", format: "status" },
    { key: "scheduledAt", label: "Scheduled", format: "date" },
    { key: "expiresAt", label: "Expires", format: "date" },
    { key: "reads", label: "Read by", format: "number" },
    { key: "status", label: "Status", format: "status" },
    { key: "emailTopic", label: "Email" },
    { key: "emailStatus", label: "Email result" },
  ],
  primary: { label: "New Announcement", kind: "create" },
  fields: [
    { key: "title", label: "Title", required: true },
    { key: "body", label: "Message", type: "textarea", required: true, placeholder: "What should traders know?" },
    { key: "audience", label: "Audience", type: "select", options: ["All Traders", "Challenge Traders", "Funded Traders", "Affiliates", "One email address"] },
    { key: "recipientEmail", label: "Recipient email (only for One email address)", type: "email", placeholder: "trader@example.com" },
    { key: "type", label: "Type", type: "select", options: ["info", "warning", "banner"], help: "A banner stays pinned at the top of the trader dashboard." },
    // The labels of "Email" must match ANNOUNCEMENT_TOPICS in the backend email.service.ts
    { key: "emailTopic", label: "Email", type: "select", options: ["No email", "Platform update", "Maintenance", "Giveaway", "Exclusive offer", "Custom banner", "General message"], help: "Sends this announcement by email to the audience, with the banner of the topic." },
    { key: "sender", label: "Send from", type: "select", options: ["noreply@perpeye.xyz", "support@perpeye.xyz", "info@perpeye.xyz"] },
    // The labels must match CERTIFICATE_CHOICES in the backend certificate-mail.ts
    { key: "certificate", label: "Attach certificate", type: "select", options: ["None", "Affiliate certificate", "Challenge pass certificate", "Payout certificate", "Lifetime payout certificate"], help: "Each person gets their own certificate. People who have not earned it are skipped." },
    { key: "emailHighlight", label: "Highlighted line in the email (optional)", placeholder: "27 Dec 2026 | 02:00 - 02:30" },
    { key: "bannerImage", label: "Own banner image (optional)", type: "image", help: "JPG or PNG, about 2:1. Replaces the topic banner. Required for Custom banner." },
    { key: "scheduledAt", label: "Publish on (optional)", type: "date" },
    { key: "expiresAt", label: "Hide on (optional)", type: "date" },
    { key: "status", label: "Status", type: "select", options: ["draft", "published"], help: "Saving as published sends the email (once)." },
  ],
  filters: [{ key: "status", label: "Status" }, { key: "audience", label: "Audience" }, { key: "type", label: "Type" }],
  actions: [
    { label: "Publish", action: "publish", tone: "success", success: "Announcement published.", show: (r) => r.status === "draft", confirm: "Publish this announcement? If it has an email topic, it is emailed to the whole audience." },
    { label: "Send test email", action: "test-email", success: "Test email sent.", show: (r) => !!r.emailTopic && r.emailTopic !== "No email", inputs: [{ key: "to", label: "Send to", type: "email", required: true }] },
    { label: "Unpublish", action: "unpublish", success: "Announcement unpublished.", show: (r) => r.status === "published" },
  ],
  bulkActions: [{ label: "Publish selected", action: "publish", success: "Announcements published." }],
  detail: [{ label: "Overview", kind: "fields" }, { label: "History", kind: "timeline" }],
  detailTitle: (r) => String(r.title),
  exportName: "announcements",
  emptyText: "No announcements yet.",
};

function Announcements() {
  return <ResourcePage config={config} />;
}

export const page: AdminPage = { key: "announcements", label: "Announcements", group: "Communication", component: Announcements };