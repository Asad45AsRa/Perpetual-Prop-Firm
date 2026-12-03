"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { usernameSchema, type UsernameValues } from "../schemas";
import { OnboardingCard } from "../OnboardingCard";
import { GoldButton } from "../GoldButton";
import { FieldError, TextField } from "../Field";

type Props = {
  defaultValue?: string;
  onSubmit: (values: UsernameValues) => void | Promise<void>;
  serverError?: string;
};

export function UsernameStep({ defaultValue = "", onSubmit, serverError }: Props) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<UsernameValues>({
    resolver: zodResolver(usernameSchema),
    defaultValues: { username: defaultValue },
  });

  return (
    // Figma reads "create and account" — typo fixed.
    <OnboardingCard title="Welcome to Perpeye" subtitle="Sign in or create an account below">
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-[64px]">
        <TextField
          id="username"
          label="Username"
          placeholder="Enter username"
          autoComplete="username"
          autoFocus
          error={errors.username?.message}
          {...register("username")}
        />
        <FieldError id="username-server-error" message={serverError} />
        <GoldButton type="submit" className="mt-[32px]" disabled={isSubmitting}>
          Continue
        </GoldButton>
      </form>
    </OnboardingCard>
  );
}
