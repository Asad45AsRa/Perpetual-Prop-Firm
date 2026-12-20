import { env } from "@/lib/env";

type RequestOptions = Omit<RequestInit, "body"> & { body?: unknown };

// Error thrown for every failed backend call.
// It keeps the HTTP status (the admin console signs out on 401) and the request id,
// so an admin can quote the id and a developer can find the matching server log line.
export class ApiError extends Error {
  status: number;
  code?: string;
  requestId?: string;
  /** Extra data of the refusal (for example the TP / SL issues of INVALID_TP_SL). */
  details?: unknown;

  constructor(message: string, status: number, code?: string, requestId?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

// Writes (POST / PATCH / PUT / DELETE) still waiting for the backend's answer. The version-update reload waits for these,
// so an order request is never cut off before its acknowledgement arrives.
let writesInFlight = 0;

/** Resolves once no write is in flight, or after `timeoutMs` (then false). */
export async function writesSettled(timeoutMs = 15_000): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (writesInFlight > 0) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
  return true;
}

// Small wrapper around fetch for talking to the backend API
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const write = !!rest.method && rest.method.toUpperCase() !== "GET";

  if (write) writesInFlight++;
  let res: Response;
  try {
    res = await fetch(`${env.NEXT_PUBLIC_API_URL}${path}`, {
      ...rest,
      credentials: "include", // send auth cookies to the backend
      headers: { "Content-Type": "application/json", ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } finally {
    if (write) writesInFlight--;
  }

  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new ApiError(
      error.message ?? `Request failed with status ${res.status}`,
      res.status,
      error.code,
      error.requestId ?? res.headers.get("x-request-id") ?? undefined,
      error.details,
    );
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
