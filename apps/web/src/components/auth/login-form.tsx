"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { createLoginSchema } from "@/components/auth/auth-schemas";
import { ErrorBanner } from "@/components/auth/error-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { getSafeAuthContinuationRedirect, resolvePostAuthDestination } from "@/lib/safe-redirect";

type LoginFormData = z.infer<ReturnType<typeof createLoginSchema>>;

export function LoginForm() {
  const tAuth = useTranslations("auth");
  const router = useRouter();
  const { login } = useAuth();
  const [apiError, setApiError] = useState<unknown | null>(null);
  const [lastAttemptedEmail, setLastAttemptedEmail] = useState("");
  const loginSchema = useMemo(() => createLoginSchema(tAuth), [tAuth]);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      const url = new URL(window.location.href);
      const emailParam = url.searchParams.get("email");
      const hasPasswordParam = url.searchParams.has("password");

      if (emailParam) {
        setValue("email", emailParam);
      }

      if (hasPasswordParam) {
        url.searchParams.delete("password");
        const newSearch = url.searchParams.toString();
        window.history.replaceState(null, "", url.pathname + (newSearch ? `?${newSearch}` : ""));
      }
    } catch {
      // Ignored
    }
  }, [setValue]);

  async function onSubmit(data: LoginFormData) {
    setApiError(null);
    setLastAttemptedEmail(data.email.trim());

    try {
      const result = await login(data);
      const search = typeof window !== "undefined" ? window.location.search : "";
      const continuation = getSafeAuthContinuationRedirect(
        new URLSearchParams(search).get("redirect"),
      );

      if (result.twoFactorRedirect || result.session?.mfaChallengeRequired) {
        const target = continuation
          ? (`/2fa?redirect=${encodeURIComponent(continuation)}` as Route)
          : ("/2fa" as Route);
        router.push(target);
        return;
      }

      if (result.session?.mfaSetupRequired) {
        const target = continuation
          ? (`/2fa/setup?redirect=${encodeURIComponent(continuation)}` as Route)
          : ("/2fa/setup" as Route);
        router.push(target);
        return;
      }

      const target = resolvePostAuthDestination({
        platformAdmin: result.session?.user.platformAdmin,
        membershipsCount: result.session?.memberships?.length ?? 0,
        continuation,
        search,
      });
      router.push(target);
    } catch (err) {
      setApiError(err);
    }
  }

  const verifyIntent = (apiError as { verifyIntent?: { exp: string; sig: string } } | null)
    ?.verifyIntent;
  const verifyEmailHref = (() => {
    if (!lastAttemptedEmail) {
      return "/verify-email" as Route;
    }
    const params = new URLSearchParams({ email: lastAttemptedEmail });
    if (verifyIntent?.exp && verifyIntent?.sig) {
      params.set("exp", verifyIntent.exp);
      params.set("sig", verifyIntent.sig);
    }
    return `/verify-email?${params.toString()}` as Route;
  })();

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card/95 shadow-[0_24px_64px_-28px_color-mix(in_oklch,var(--primary)_35%,transparent)] backdrop-blur-sm">
      <div className="border-b border-border/70 bg-muted/25 px-6 py-6 sm:px-7">
        <p className="mb-2 text-xs font-semibold tracking-[0.12em] text-primary uppercase">
          {tAuth("loginEyebrow")}
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          {tAuth("loginTitle")}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {tAuth("loginDescription")}
        </p>
      </div>

      <form
        method="post"
        action="#"
        className="px-6 py-6 sm:px-7 sm:py-7"
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit(onSubmit)(e);
        }}
      >
        <div className="space-y-5">
          {apiError ? <ErrorBanner error={apiError} /> : null}

          <div className="space-y-2">
            <Label htmlFor="email" className="text-sm font-medium">
              {tAuth("email")}
            </Label>
            <Input
              id="email"
              type="email"
              placeholder={tAuth("emailPlaceholder")}
              autoComplete="email"
              className="h-11"
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="password" className="text-sm font-medium">
                {tAuth("password")}
              </Label>
              <Link
                href={"/forgot-password" as Route}
                className="text-xs font-medium text-primary hover:underline"
              >
                {tAuth("forgotPassword")}
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              placeholder={tAuth("passwordPlaceholder")}
              autoComplete="current-password"
              className="h-11"
              {...register("password")}
            />
            {errors.password ? (
              <p className="text-xs text-destructive">{errors.password.message}</p>
            ) : null}
          </div>

          <Button
            type="submit"
            className="h-11 w-full text-[15px]"
            loading={isSubmitting}
            disabled={isSubmitting}
          >
            {tAuth("loginSubmit")}
          </Button>

          <div className="space-y-2 text-center text-xs leading-relaxed text-muted-foreground">
            {(apiError as { code?: unknown } | null)?.code === "EMAIL_NOT_VERIFIED" ? (
              <p>
                {tAuth("verifyEmailRequiredHint")}{" "}
                <Link href={verifyEmailHref} className="font-medium text-primary hover:underline">
                  {tAuth("goToVerifyEmail")}
                </Link>
              </p>
            ) : null}
            <p className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2.5 text-start">
              {tAuth("inviteOnlyLoginHint")}
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
