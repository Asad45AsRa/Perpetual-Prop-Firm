"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { getGoogleAccount } from "@/lib/firebase";
import { resendEmail, saveProfile, startGoogle, startAffiliateEmail, usernameAvailable, verifyEmail } from "@/components/auth/authApi";
import { AFFILIATE_DASHBOARD_ROUTE } from "./constants";
import type { AvatarValues, CodeValues, UsernameValues, WelcomeValues } from "./schemas";
import { Stepper } from "./Stepper";
import { PromoPanel } from "./PromoPanel";
import { WelcomeStep } from "./steps/WelcomeStep";
import { EmailCodeStep } from "./steps/EmailCodeStep";
import { UsernameStep } from "./steps/UsernameStep";
import { AvatarStep } from "./steps/AvatarStep";

const TOTAL_STEPS = 4;

type Draft = Partial<WelcomeValues> & { username?: string };

/** Full-screen backdrop: the Figma page background (dark with soft gold glows in the corners), cover-fitted. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden bg-ink">
      {/* Same CSS glow as the dashboards (no image): warm light top-left and bottom-right on #0F0F0F. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_45%_55%_at_0%_0%,rgba(255,247,228,0.2)_0%,rgba(255,247,228,0.08)_45%,rgba(255,247,228,0)_100%),radial-gradient(ellipse_40%_50%_at_100%_100%,rgba(255,247,228,0.14)_0%,rgba(255,247,228,0.05)_45%,rgba(255,247,228,0)_100%)]" />
    </div>
  );
}

function Disclaimer({ className }: { className?: string }) {
  return (
    <p className={cn("text-center text-[12px] leading-[1.3] text-[#606060]", className)}>
      Perpeye offers trading evaluations in a simulated environment. By proceeding,
      <br className="hidden sm:block" /> you accept our{" "}
      <Link href="/terms" className="text-[#888] underline hover:text-white">
        Terms
      </Link>{" "}
      and acknowledge our{" "}
      <Link href="/privacy" className="text-[#888] underline hover:text-white">
        Privacy Policy
      </Link>
      .
    </p>
  );
}

export function AffiliateJoinFlow() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>({});

  const next = useCallback((patch: Partial<Draft> = {}) => {
    setDraft((d) => ({ ...d, ...patch }));
    setStep((s) => Math.min(s + 1, TOTAL_STEPS - 1));
  }, []);

  // Real backend sign-in, same calls as the trader /login flow with portal AFFILIATE. Refs keep the callbacks stable:
  // the code step re-submits when its onSubmit changes.
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef("");
  const usernameRef = useRef("");
  const busyRef = useRef(false);

  const run = useCallback(async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      busyRef.current = false;
    }
  }, []);

  const onWelcome = useCallback(
    (v: WelcomeValues) =>
      run(async () => {
        emailRef.current = v.email.trim().toLowerCase();
        await startAffiliateEmail(emailRef.current, v.platform, v.handle.trim());
        next(v);
      }),
    [run, next],
  );

  const onGoogle = () =>
    void run(async () => {
      const google = await getGoogleAccount();
      const { email } = await startGoogle(google.idToken, "AFFILIATE");
      emailRef.current = email;
      next({ email, username: google.username });
    });
  const onResend = useCallback(() => void run(() => resendEmail(emailRef.current).then(() => undefined)), [run]);

  // An existing affiliate with a finished profile goes straight to the dashboard
  const onCode = useCallback(
    ({ code }: CodeValues) =>
      run(async () => {
        const res = await verifyEmail(emailRef.current, code);
        if (res.needsProfile) next();
        else router.push(AFFILIATE_DASHBOARD_ROUTE);
      }),
    [run, next, router],
  );

  const onUsername = useCallback(
    ({ username }: UsernameValues) =>
      run(async () => {
        const r = await usernameAvailable(username);
        if (!r.available) throw new Error("That username is taken. Pick another one.");
        usernameRef.current = username;
        next({ username });
      }),
    [run, next],
  );

  const onAvatar = useCallback(
    ({ avatar }: AvatarValues) =>
      run(async () => {
        await saveProfile(usernameRef.current, avatar);
        router.push(AFFILIATE_DASHBOARD_ROUTE);
      }),
    [run, router],
  );

  // Coin promo card beside every step, the first (email) step included
  const withPromo = true;

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ink px-4 py-10">
      <Backdrop />

      <div className="relative flex w-full items-start justify-center">
        {/* Left column: stepper (459) + card (457) + disclaimer */}
        <div className="w-full max-w-[459px]">
          <Stepper total={TOTAL_STEPS} current={step} />

          <div className="mt-[16px] px-px">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className={cn(withPromo && "lg:[&>section]:h-[425px]")}
              >
                {step === 0 && (
                  <WelcomeStep defaultValues={draft} onSubmit={onWelcome} onGoogle={onGoogle} />
                )}
                {step === 1 && (
                  <EmailCodeStep onSubmit={onCode} onResend={onResend} onBack={() => { setError(null); setStep(0); }} />
                )}
                {step === 2 && (
                  <UsernameStep defaultValue={draft.username} onSubmit={onUsername} />
                )}
                {step === 3 && (
                  <AvatarStep onSubmit={onAvatar} />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {error && (
            <p role="alert" className="mt-[12px] text-center text-[12px] text-[#E5484D]">
              {error}
            </p>
          )}

          <Disclaimer className={withPromo ? "mt-[25px]" : "mt-[14px]"} />
        </div>

        {/* Right promo card, flush against the form card; needs ~916px, so hidden below lg */}
        {withPromo && <PromoPanel className="-ml-px mt-[38px] hidden lg:block" />}
      </div>
    </main>
  );
}