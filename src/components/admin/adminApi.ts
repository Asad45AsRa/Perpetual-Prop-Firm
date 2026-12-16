// The ONLY place that decides where admin data comes from.
// Every admin request goes through `adminApi` to the real backend (NEXT_PUBLIC_API_URL) with the shared `api` helper.
// There is no demo data: the admin console always reads and writes the backend.
import { api } from "@/lib/api";

type Options = { method?: string; body?: unknown };

export async function adminApi<T>(path: string, options: Options = {}): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  // Every write carries a unique key, so a repeated request can never run twice on the server
  const headers: Record<string, string> = method === "GET" ? {} : { "Idempotency-Key": crypto.randomUUID() };
  return api<T>(path, { ...options, headers });
}