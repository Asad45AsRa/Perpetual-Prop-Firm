"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { getGoogleAccount } from "@/lib/firebase";
import { getStoredReferralCode } from "@/lib/referral";
import { resendEmail, saveProfile, startGoogle, startEmail, usernameAvailable, verifyEmail } from "./authApi";
import { AUTH_REDIRECT_ROUTE } from "./constants";
import type { AvatarValues, CodeValues, UsernameValues, WelcomeValues } from "./schemas";
import { Stepper } from "./Stepper";
import { PromoPanel } from "./PromoPanel";
import { WelcomeStep } from "./steps/WelcomeStep";
import { EmailCodeStep } from "./steps/EmailCodeStep";
import { UsernameStep } from "./steps/UsernameStep";
import { AvatarStep } from "./steps/AvatarStep";

const TOTAL_STEPS = 4;

type Draft = Partial<WelcomeValues> & { username?: string; avatar?: string };

/** Full-screen backdrop: #0F0F0F with the two big gold glow sweeps from Figma. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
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

export function AuthFlow() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>({});

  const next = useCallback((patch: Partial<Draft> = {}) => {
    setDraft((d) => ({ ...d, ...patch }));
    setStep((s) => Math.min(s + 1, TOTAL_STEPS - 1));
  }, []);

  // Real backend sign-in (/auth/...). Refs keep the callbacks stable: the code step re-submits when its onSubmit changes.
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
        await startEmail(emailRef.current, v.referral || undefined);
        next(v);
      }),
    [run, next],
  );

  const onGoogle = () =>
    void run(async () => {
      const google = await getGoogleAccount();
      const { email } = await startGoogle(google.idToken, "TRADER", getStoredReferralCode() || undefined);
      emailRef.current = email;
      next({ email, username: google.username });
    });

  const onResend = useCallback(() => void run(() => resendEmail(emailRef.current).then(() => undefined)), [run]);

  // Code step: an existing trader with a finished profile goes straight to the dashboard.
  const onCode = useCallback(
    ({ code }: CodeValues) =>
      run(async () => {
        const res = await verifyEmail(emailRef.current, code);
        if (res.needsProfile) next();
        else router.push(AUTH_REDIRECT_ROUTE);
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
        router.push(AUTH_REDIRECT_ROUTE);
      }),
    [run, router],
  );

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ink px-4 py-10">
      <Backdrop />

      {/*
        Responsive layout
        - mobile (< md):  promo on top, stepper + form card below (single column, full width)
        - tablet (md):    same stacked order, centered at a wider max width (560px)
        - desktop (lg+):  form on the left, promo flush on the right (original Figma layout)
      */}
      <div className="relative flex w-full flex-col items-center gap-[20px] lg:grid lg:w-auto lg:grid-cols-[459px_457px] lg:grid-rows-[auto_auto_auto] lg:justify-center lg:gap-0">
        {/* Promo: first on mobile/tablet; desktop: right column, same row as the form card */}
        <PromoPanel className="max-lg:hidden order-1 max-w-[459px] md:max-w-[560px] lg:order-none lg:col-start-2 lg:row-start-2 lg:-ml-px lg:mt-[16px] lg:max-w-none lg:self-start" />

        {/* Form column: on desktop its children are placed straight into the grid (lg:contents) */}
        <div className="order-2 w-full max-w-[459px] shrink-0 md:max-w-[560px] lg:contents">
          <div className="lg:col-start-1 lg:row-start-1">
            <Stepper total={TOTAL_STEPS} current={step} />
          </div>

          <div className="mt-[16px] px-px lg:col-start-1 lg:row-start-2">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="[&>section]:min-h-[425px] lg:[&>section]:h-[425px]"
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
                {step === 3 && <AvatarStep onSubmit={onAvatar} />}
              </motion.div>
            </AnimatePresence>
          </div>

          {error && (
            <p role="alert" className="mt-[12px] text-center text-[12px] text-[#E5484D]">
              {error}
            </p>
          )}

          <Disclaimer className="mt-[25px] lg:col-start-1 lg:row-start-3" />
        </div>
      </div>
    </main>
  );
}