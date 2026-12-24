/* Keeps the referral code from a /ref/<CODE> link until the visitor signs up. */

const KEY = "referralCode";

export function storeReferralCode(code: string) {
  try {
    window.localStorage.setItem(KEY, code);
  } catch {
    // Storage blocked (private mode): the visitor can still type the code on sign-up.
  }
}

export function getStoredReferralCode(): string {
  try {
    const code = window.localStorage.getItem(KEY) ?? "";
    return /^[A-Za-z0-9_-]{1,32}$/.test(code) ? code : "";
  } catch {
    return "";
  }
}