"use client";

import { useRef, useState, type FormEvent } from "react";
import { Btn, Card, describeError, downloadCsv, FormField, formatDate, Pill, SelectInput, StateMessage, statusTone, Table, TextInput, useToast } from "../ui";
import { adminApi } from "../adminApi";
import { useAdminMutation, useAdminNavigate, useAdminQuery } from "../adminData";
import { useAdminSession } from "../Adminauth";
import { STAGE, STAGES } from "../constants";
import type { AdminPage, ListResponse } from "../types";

type Row = Record<string, unknown>;

/* ───────────── Winner accounts: free $10K Breeze accounts from the waitlist winners file ───────────── */

/**
 * Reads the winners file downloaded from the waitlist admin (.csv or .txt) or any plain list of emails.
 *
 * Rule: EVERY row with an email is ONE $10K account. The same row twice in the file = two accounts (a "double").
 *
 * Duplicate protection: every account has a stable `grantKey`.
 *  - A winners row (day, round, rank, username, email ...) is keyed by the row itself, so uploading the same file again, or
 *    a bigger "all winners" file that contains rows you already gave, never creates a second account for those rows.
 *  - A bare email list (one email per line) is keyed by the list itself: the same list again does nothing, a different list
 *    gives new accounts even for an email that was in an earlier list.
 *  - The same row/email repeated inside ONE file counts 1, 2, ... so a double entry gives a double.
 */
const MAX_ACCOUNTS_PER_EMAIL = 10;
const MAX_SLOTS_PER_FILE = 500;

const EMAIL_FIND = /[A-Z0-9._%+'-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;

type ParsedRow = { email: string; bare: boolean; line: string };
type GrantSlot = { email: string; n: number; grantKey: string };

/** Short stable hash (24 hex chars). SHA-256 when available, otherwise a simple fallback (non-secure http pages). */
async function sha24(text: string): Promise<string> {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    let a = 5381, b = 52711;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = ((a * 33) ^ c) >>> 0;
      b = ((b * 31) ^ c) >>> 0;
    }
    return (a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0") + text.length.toString(16).padStart(8, "0")).slice(0, 24);
  }
}

const normLine = (l: string) => l.toLowerCase().replace(/["']/g, "").replace(/\s+/g, " ").trim();

/** Rows with an email, in file order. Repeats are kept on purpose (a repeat = a double). Lines without an email are ignored. */
function parseRows(text: string): ParsedRow[] {
  const out: ParsedRow[] = [];
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const found = raw.match(EMAIL_FIND);
    if (!found) continue;
    const onlyEmails = raw.replace(EMAIL_FIND, "").replace(/[\s,;"'|<>]/g, "") === "";
    if (onlyEmails) {
      for (const e of found) out.push({ email: e.toLowerCase(), bare: true, line: e.toLowerCase() });
    } else {
      out.push({ email: found[0].toLowerCase(), bare: false, line: normLine(raw) });
    }
  }
  return out;
}

/** One slot per account. `n` counts how often the same row (or bare email in this list) appeared before. */
async function buildSlots(rows: ParsedRow[]): Promise<GrantSlot[]> {
  const listId = await sha24(rows.map((r) => (r.bare ? r.email : r.line)).join("\n"));
  const seen = new Map<string, number>();
  const slots: GrantSlot[] = [];
  for (const r of rows) {
    const basis = r.bare ? `list|${listId}|${r.email}` : `row|${r.line}`;
    const n = (seen.get(basis) ?? 0) + 1;
    seen.set(basis, n);
    slots.push({ email: r.email, n, grantKey: `w1:${await sha24(basis)}:${n}` });
  }
  return slots;
}

/** Manual add: every click is a new set of accounts (same id only for a retry of that click). */
function manualSlots(email: string, count: number, clickId: string): GrantSlot[] {
  return Array.from({ length: count }, (_, i) => ({ email, n: i + 1, grantKey: `m:${clickId}:${i + 1}` }));
}

/** Summary shown before sending: unique emails and accounts per email. */
function summarize(slots: GrantSlot[]) {
  const counts = new Map<string, number>();
  for (const s of slots) counts.set(s.email, (counts.get(s.email) ?? 0) + 1);
  return { total: slots.length, unique: counts.size, rows: Array.from(counts, ([email, count]) => ({ email, count })) };
}

type HistoryRow = { grantKey: string; email: string; accountId: string; givenAt: string };
type Result = { grantKey: string; email: string; status: "created" | "already_granted" | "failed"; accountId?: string; error?: string };

const CHUNK = 25; // accounts per request (the server handles them one by one)
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 20);

// Gives free $10K Breeze accounts to the winners.
// Upload the winners file downloaded from the waitlist admin (or add one email); every row = one account, created and emailed at once.
// History: GET /admin/winner-grants, already-given check: POST /admin/winner-grants/check, give: POST /admin/winner-grants { slots }
function WinnerAccounts() {
  const toast = useToast();
  const logout = useAdminSession((s) => s.logout);
  const history = useAdminQuery<{ items: HistoryRow[] }>("winner-grants", "/admin/winner-grants");

  const [file, setFile] = useState<{ name: string; slots: GrantSlot[]; granted: Set<string> } | null>(null);
  const [email, setEmail] = useState("");
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [retry, setRetry] = useState<GrantSlot[] | null>(null);
  const manualClick = useRef<{ email: string; count: number; id: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const fail = (err: unknown) => {
    if ((err as { status?: number }).status === 401) logout((err as Error).message);
    return describeError(err);
  };

  async function pickFile(f: File | undefined) {
    setNote(null); setRetry(null); setFile(null);
    if (!f) return;
    if (f.size > 2_000_000) return setNote({ ok: false, text: "File is too big (max 2 MB)." });
    const rows = parseRows(await f.text());
    if (!rows.length) return setNote({ ok: false, text: "No email found in this file." });
    const slots = await buildSlots(rows);
    if (slots.length > MAX_SLOTS_PER_FILE) return setNote({ ok: false, text: `Too many rows (${slots.length}). Max ${MAX_SLOTS_PER_FILE} per file.` });
    if (summarize(slots).rows.some((r) => r.count > MAX_ACCOUNTS_PER_EMAIL)) return setNote({ ok: false, text: `One email appears more than ${MAX_ACCOUNTS_PER_EMAIL} times. Check the file.` });
    try {
      const chk = await adminApi<{ granted: string[] }>("/admin/winner-grants/check", { method: "POST", body: { keys: slots.map((s) => s.grantKey) } });
      setFile({ name: f.name, slots, granted: new Set(chk.granted) });
    } catch (err) {
      setNote({ ok: false, text: fail(err) });
    }
  }

  /** Sends slots in chunks. Safe to repeat: a slot that already has its account is never created again. */
  async function send(slots: GrantSlot[]) {
    setBusy(true); setNote(null); setRetry(null);
    let created = 0, already = 0, firstError = "";
    const failed: GrantSlot[] = [];
    for (let i = 0; i < slots.length; i += CHUNK) {
      const part = slots.slice(i, i + CHUNK);
      setProgress(`Sending ${Math.min(i + CHUNK, slots.length)} / ${slots.length} ...`);
      try {
        const res = await adminApi<{ results: Result[] }>("/admin/winner-grants", { method: "POST", body: { slots: part.map(({ email: e, grantKey }) => ({ email: e, grantKey })) } });
        for (const r of res.results) {
          if (r.status === "created") created++;
          else if (r.status === "already_granted") already++;
          else { failed.push(part.find((s) => s.grantKey === r.grantKey)!); firstError ||= r.error || "Failed."; }
        }
      } catch (err) {
        failed.push(...part);
        firstError ||= fail(err);
      }
    }
    const text = [`${created} account${created === 1 ? "" : "s"} created`, already ? `${already} already given (skipped)` : "", failed.length ? `${failed.length} failed: ${firstError}` : ""].filter(Boolean).join(" · ") + ".";
    setNote({ ok: failed.length === 0, text });
    if (failed.length) setRetry(failed);
    if (created) toast(`${created} Breeze $10K account${created === 1 ? "" : "s"} issued.`);
    setProgress("");
    history.refetch();
    setBusy(false);
  }

  async function sendFile() {
    if (!file || busy) return;
    const todo = file.slots.filter((s) => !file.granted.has(s.grantKey));
    if (!window.confirm(`Give ${todo.length} new $10K Breeze account(s)?\n\nEach account is created and emailed right away. This cannot be undone.`)) return;
    await send(file.slots);
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function sendManual(e: FormEvent) {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (busy) return;
    if (!EMAIL_OK.test(em)) return setNote({ ok: false, text: "Enter a valid email." });
    if (!window.confirm(`Give ${count} $10K Breeze account${count > 1 ? "s" : ""} to ${em}?\n\nIt is created and emailed right away. This cannot be undone.`)) return;
    // One click = one id. A retry of the SAME click (same email + count) reuses it, so it can never double.
    if (!manualClick.current || manualClick.current.email !== em || manualClick.current.count !== count) manualClick.current = { email: em, count, id: newId() };
    await send(manualSlots(em, count, manualClick.current.id));
    manualClick.current = null;
    setEmail(""); setCount(1);
  }

  const sum = file ? summarize(file.slots) : null;
  const newInFile = file ? file.slots.filter((s) => !file.granted.has(s.grantKey)).length : 0;
  const items = history.data?.items ?? [];

  return (
    <Card title="Winner accounts: $10K Breeze">
      <p className="text-[13px] text-white/60">
        Upload the winners file downloaded from the waitlist admin (.csv or .txt), or add one email. Every email row gets one $10K Breeze account, created and emailed automatically.
        The same row twice in the file gives a double. Uploading the same file again never creates the same account twice.
      </p>

      <div className="mt-4 flex flex-wrap gap-4">
        <div className="min-w-[300px] flex-1 border-[0.7px] border-white/[0.13] p-4">
          <h3 className="text-[14px] text-white">Upload file</h3>
          <input
            ref={fileInput} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" disabled={busy}
            onChange={(e) => pickFile(e.target.files?.[0])}
            className="mt-3 block w-full text-[13px] text-white/70 file:mr-3 file:border-[0.7px] file:border-white/[0.13] file:bg-white/[0.06] file:px-3 file:py-1.5 file:text-[13px] file:text-white"
          />
          {file && sum && (
            <div className="mt-3">
              <p className="text-[13px] text-white/80">
                {file.name}: {sum.total} account(s) for {sum.unique} email(s)
                {newInFile < sum.total && <span className="text-white/50"> · {sum.total - newInFile} already given (will be skipped)</span>}
              </p>
              <ul className="mt-2 max-h-[180px] divide-y divide-white/5 overflow-auto text-[12px]">
                {sum.rows.map((r) => (
                  <li key={r.email} className="flex justify-between gap-3 py-1">
                    <span className="text-white/70">{r.email}</span>
                    <span className={r.count > 1 ? "text-gold-accent" : "text-white/40"}>{r.count > 1 ? `x${r.count} (double)` : "x1"}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3">
                <Btn tone="gold" onClick={sendFile} disabled={busy || newInFile === 0}>
                  {busy ? "Please wait…" : newInFile === 0 ? "Nothing new to send" : `Give ${newInFile} account${newInFile > 1 ? "s" : ""}`}
                </Btn>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={sendManual} className="min-w-[300px] flex-1 border-[0.7px] border-white/[0.13] p-4">
          <h3 className="text-[14px] text-white">Add one email</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <div className="min-w-[200px] flex-1">
              <TextInput placeholder="winner@email.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
            </div>
            <select
              value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy} aria-label="Number of accounts"
              className="h-[40px] border-[0.7px] border-white/[0.13] bg-white/[0.06] px-3 text-[14px] text-white outline-none focus:border-gold-accent"
            >
              {Array.from({ length: MAX_ACCOUNTS_PER_EMAIL }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? "1 account" : `${n} accounts (double+)`}</option>)}
            </select>
          </div>
          <div className="mt-3">
            <Btn type="submit" tone="gold" disabled={busy || !email.trim()}>{busy ? "Please wait…" : "Give account"}</Btn>
          </div>
        </form>
      </div>

      {progress && <p className="mt-3 text-[13px] text-white/70">{progress}</p>}
      {note && <p role="status" className={`mt-3 text-[13px] ${note.ok ? "text-success" : "text-red-400"}`}>{note.text}</p>}
      {retry && <div className="mt-2"><Btn tone="danger" disabled={busy} onClick={() => send(retry)}>Retry {retry.length} failed (no duplicates)</Btn></div>}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <h3 className="text-[14px] text-white/70">Accounts given ({items.length})</h3>
        <Btn disabled={items.length === 0} onClick={() => downloadCsv("breeze-accounts-given.csv", items.map((r) => ({ email: r.email, accountId: r.accountId, givenAt: r.givenAt })))}>Download .csv</Btn>
      </div>
      {history.isPending ? (
        <StateMessage>Loading…</StateMessage>
      ) : history.error ? (
        <StateMessage error onRetry={() => history.refetch()}>{history.error.message}</StateMessage>
      ) : items.length === 0 ? (
        <StateMessage>No account given yet.</StateMessage>
      ) : (
        <div className="mt-2 max-h-[320px] overflow-auto">
          <Table
            heads={["Email", "Account", "Status", "Given"]}
            rows={items.slice(0, 300).map((r) => [r.email, r.accountId.slice(0, 8), <Pill key="s" tone="green">Given</Pill>, formatDate(r.givenAt)])}
          />
        </div>
      )}
    </Card>
  );
}

// Issue a challenge or funded account with an audit reason.
// Plans: GET /admin/plans, traders: GET /admin/traders, history: GET /admin/issuance,
// submit: POST /admin/issuance { traderName, planId, stage, reason }
function AccountIssuance() {
  const toast = useToast();
  const go = useAdminNavigate();
  const issue = useAdminMutation();
  const traders = useAdminQuery<ListResponse<Row>>("traders", "/admin/traders");
  const plans = useAdminQuery<ListResponse<Row>>("plans", "/admin/plans");
  const history = useAdminQuery<ListResponse<Row>>("issuance", "/admin/issuance");

  const [traderName, setTraderName] = useState("");
  const [planId, setPlanId] = useState("");
  const [stage, setStage] = useState<string>(STAGE.challenge);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [capital, setCapital] = useState("");

  const planItems = plans.data?.items ?? [];
  const planLabel = (p: Row) => !Number(p.capital) ? String(p.name) : `${p.name} ${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Number(p.capital))}`;
  // A plan without a challenge phase (Instant) is issued as Funded only
  const selectedPlan = planItems.find((p) => String(p.id) === (planId || String(planItems[0]?.id)));
  const fundedOnly = selectedPlan?.challengeRequired === "no";
  const issueStage = fundedOnly ? STAGE.funded : stage;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!traderName.trim()) return setError("Enter the trader email or username.");
    if (!reason.trim()) return setError("Enter a reason so the action is logged.");
    const needsCapital = !Number(planItems.find((p) => String(p.id) === (planId || String(planItems[0]?.id)))?.capital);
    if (needsCapital && !(Number(capital) > 0)) return setError("Enter the account capital.");
    setError("");
    issue.mutate(
      { path: "/admin/issuance", body: { traderName: traderName.trim(), planId: planId || String(planItems[0]?.id), stage: issueStage, reason: reason.trim(), ...(needsCapital ? { capital: Number(capital) } : {}) } },
      {
        onSuccess: () => {
          toast("Account issued.");
          setReason("");
          go("accounts");
        },
        onError: (err) => toast(describeError(err), true),
      },
    );
  };

  return (
    <>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,520px)_1fr]">
      <Card title="Issue an account">
        {traders.isPending || plans.isPending ? (
          <StateMessage>Loading…</StateMessage>
        ) : (
          <form onSubmit={submit} noValidate className="grid gap-4">
            <FormField label="Trader" htmlFor="is-trader">
              <TextInput id="is-trader" list="is-trader-list" placeholder="Search or type email / username" value={traderName} onChange={(e) => setTraderName(e.target.value)} />
              <datalist id="is-trader-list">
                {(traders.data?.items ?? []).map((t) => <option key={String(t.id)} value={String(t.email)}>{String(t.username ?? t.name)}</option>)}
              </datalist>
            </FormField>
            <FormField label="Plan" htmlFor="is-plan">
              <select
                id="is-plan"
                value={planId || String(planItems[0]?.id ?? "")}
                onChange={(e) => setPlanId(e.target.value)}
                className="h-[40px] w-full border-[0.7px] border-white/[0.13] bg-white/[0.06] px-[14px] text-[14px] text-white outline-none focus:border-gold-accent"
              >
                {planItems.map((p) => <option key={String(p.id)} value={String(p.id)}>{planLabel(p)}</option>)}
              </select>
            </FormField>
            {!Number(planItems.find((p) => String(p.id) === (planId || String(planItems[0]?.id)))?.capital) && (
              <FormField label="Account capital (USD)" htmlFor="is-capital">
                <TextInput id="is-capital" type="number" min={1} placeholder="10000" value={capital} onChange={(e) => setCapital(e.target.value)} />
              </FormField>
            )}
            <FormField label="Stage" htmlFor="is-stage">
              <SelectInput id="is-stage" options={fundedOnly ? [STAGE.funded] : STAGES} value={issueStage} onChange={(e) => setStage(e.target.value)} />
            </FormField>
            <FormField label="Reason (saved to audit log)" htmlFor="is-reason" error={error}>
              <TextInput id="is-reason" placeholder="Support compensation" value={reason} onChange={(e) => setReason(e.target.value)} />
            </FormField>
            <Btn type="submit" tone="gold" disabled={issue.isPending}>{issue.isPending ? "Issuing…" : "Issue account"}</Btn>
          </form>
        )}
      </Card>

      <Card title="Recent issuance">
        {history.isPending ? (
          <StateMessage>Loading…</StateMessage>
        ) : history.error ? (
          <StateMessage error onRetry={() => history.refetch()}>{history.error.message}</StateMessage>
        ) : history.data.items.length === 0 ? (
          <StateMessage>No accounts issued by hand yet.</StateMessage>
        ) : (
          <div className="overflow-x-auto">
            <Table
              heads={["ID", "Trader", "Plan", "Stage", "Reason", "Status", "Issued"]}
              rows={history.data.items.map((r) => [
                String(r.id), String(r.traderName), String(r.plan), String(r.stage), String(r.reason ?? "-"),
                <Pill key="s" tone={statusTone(String(r.status))}>{String(r.status)}</Pill>,
                //Asad
                formatDate(String(r.issuedAt)),
              ])}
            />
          </div>
        )}
      </Card>
    </div>
    <div className="mt-4">
      <WinnerAccounts />
    </div>
    </>
  );
}

export const page: AdminPage = { key: "issuance", label: "Account Issuance", group: "Traders & trading", component: AccountIssuance };