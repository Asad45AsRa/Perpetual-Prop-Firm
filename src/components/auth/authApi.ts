import { api } from "@/lib/api";

/*
 * Customer sign-in, all from OUR backend (/api/v1/auth/...). Passwordless: an email code, the session is an httpOnly cookie.
 *   POST  /auth/email/start      { email, portal, referralCode? }   -> sends the 6-digit code
 *   POST  /auth/email/resend     { email }
 *   POST  /auth/email/verify     { email, code }                    -> signs in (creates the account on first use)
 *   GET   /auth/username-available?username=
 *   PATCH /auth/profile          { username, avatar }               -> onboarding steps 3 and 4
 */

export type AuthUser = { id: string; email: string; username?: string | null; avatar?: string | null };
export type VerifyResult = { user: AuthUser; isNewUser: boolean; needsProfile: boolean };

export const startEmail = (email: string, referralCode?: string) =>
  api<{ ok: true }>("/auth/email/start", {
    method: "POST",
    body: { email, portal: "TRADER", ...(referralCode ? { referralCode } : {}) },
  });

// Affiliate sign-up / sign-in (/affiliates/join): the social platform and handle are optional.
export const startAffiliateEmail = (email: string, platform: string, handle: string) =>
  api<{ ok: true }>("/auth/email/start", { method: "POST", body: { email, portal: "AFFILIATE", ...(platform ? { platform } : {}), ...(handle ? { handle } : {}) } });

// Google button: the backend verifies the Firebase token and emails the 6-digit code.
export const startGoogle = (credential: string, portal: "TRADER" | "AFFILIATE", referralCode?: string) =>
  api<{ ok: true; email: string }>("/auth/google", {
    method: "POST",
    body: { credential, portal, ...(referralCode ? { referralCode } : {}) },
  });

export const resendEmail = (email: string) => api<{ ok: true }>("/auth/email/resend", { method: "POST", body: { email } });

export const verifyEmail = (email: string, code: string) =>
  api<VerifyResult>("/auth/email/verify", { method: "POST", body: { email, code } });

export const usernameAvailable = (username: string) =>
  api<{ username: string; available: boolean }>(`/auth/username-available?username=${encodeURIComponent(username)}`);

export const saveProfile = (username: string, avatar: string) =>
  api<unknown>("/auth/profile", { method: "PATCH", body: { username, avatar } });