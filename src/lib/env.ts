import { z } from "zod";

// Validate public environment variables
const envSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.string().url(),
  NEXT_PUBLIC_API_URL: z.string().url(),
  NEXT_PUBLIC_WS_URL: z.string().min(1),
});

const parsed = envSchema.parse({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
});

/**
 * The backend serves every REST route under "/api/v1" (e.g. /api/v1/terminal/markets/BTC/candles).
 * A base URL written without that prefix ("http://localhost:4000") made every request 404, so the terminal
 * silently lost its candles, order-book groups and market list. We add the prefix when it is missing,
 * so both "http://localhost:4000" and "http://localhost:4000/api/v1" work.
 */
function withApiPrefix(url: string) {
  const base = url.replace(/\/+$/, "");
  return /\/api\/v\d+$/.test(base) ? base : `${base}/api/v1`;
}

export const env = {
  ...parsed,
  NEXT_PUBLIC_API_URL: withApiPrefix(parsed.NEXT_PUBLIC_API_URL),
  // No trailing slash: the sockets append "/ws/market" and "/ws/account".
  NEXT_PUBLIC_WS_URL: parsed.NEXT_PUBLIC_WS_URL.replace(/\/+$/, ""),
};
