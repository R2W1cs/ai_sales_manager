"use client";

import { AlertTriangle, CheckCircle2, Mail, XCircle } from "lucide-react";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import React, { Suspense, useEffect, useState } from "react";

import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { ErrorBanner } from "@/components/auth/error-banner";
import {
  buildVerifyReturnPath,
  deriveVerifyEmailViewModel,
  isValidVerifyEmailParam,
  resendVerificationEmailSafe,
  verifyEmailIntentSafe,
  verifyEmailTokenSafe,
} from "@/components/auth/verify-email-helpers";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardBg,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { getSafeAuthContinuationRedirect } from "@/lib/safe-redirect";

function VerifyingSpinnerCard() {
  const tAuth = useTranslations("auth");
  return (
    <Card className="w-full border-border bg-card shadow-sm">
      <CardBg />
      <CardHeader className="space-y-1.5 text-center">
        <div className="mx-auto size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <CardTitle className="text-xl font-bold">{tAuth("verifyEmailTitle")}</CardTitle>
        <CardDescription>{tAuth("verifyingEmail")}</CardDescription>
      </CardHeader>
    </Card>
  );
}

function AlreadyVerifiedCard({
  description,
  actionHref,
  actionLabel,
}: {
  description: string;
  actionHref: Route;
  actionLabel: string;
}) {
  const tAuth = useTranslations("auth");
  return (
    <Card className="w-full border-border bg-card shadow-sm">
      <CardBg />
      <CardHeader className="space-y-1.5 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-success/15 text-success">
          <CheckCircle2 className="size-5" aria-hidden="true" />
        </div>
        <CardTitle className="text-xl font-bold">{tAuth("alreadyVerifiedTitle")}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <Link href={actionHref} className="block w-full">
          <Button className="w-full">{actionLabel}</Button>
        </Link>
      </CardContent>
    </Card>
  );
}

function DifferentAccountCard({
  currentEmail,
  targetEmail,
  signingOut,
  onSignOut,
  continueHref,
}: {
  currentEmail: string;
  targetEmail: string;
  signingOut: boolean;
  onSignOut: () => void;
  continueHref: Route;
}) {
  const tAuth = useTranslations("auth");
  return (
    <Card className="w-full border-border bg-card shadow-sm">
      <CardBg />
      <CardHeader className="space-y-1.5 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-warning/15 text-warning">
          <AlertTriangle className="size-5" aria-hidden="true" />
        </div>
        <CardTitle className="text-xl font-bold">{tAuth("differentAccountTitle")}</CardTitle>
        <CardDescription>
          {tAuth("differentAccountDesc", { currentEmail, targetEmail })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button type="button" onClick={onSignOut} disabled={signingOut} className="w-full">
          {tAuth("signOutToContinue")}
        </Button>
        <Link href={continueHref} className="block w-full">
          <Button type="button" variant="ghost" className="w-full">
            {tAuth("continueToApp")}
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}

function VerifySuccessCard({ loginHref }: { loginHref: Route }) {
  const tAuth = useTranslations("auth");
  return (
    <Card className="w-full border-border bg-card shadow-sm">
      <CardBg />
      <CardHeader className="space-y-1.5 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-success/15 text-success">
          <CheckCircle2 className="size-5" aria-hidden="true" />
        </div>
        <CardTitle className="text-xl font-bold">{tAuth("verifyEmailSuccessTitle")}</CardTitle>
        <CardDescription>{tAuth("verifyEmailSuccessDesc")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Link href={loginHref} className="block w-full">
          <Button className="w-full">{tAuth("loginSubmit")}</Button>
        </Link>
      </CardContent>
    </Card>
  );
}

function VerifyMissingParamsCard({
  isError,
  error,
  loginHref,
}: {
  isError: boolean;
  error: unknown;
  loginHref: Route;
}) {
  const tAuth = useTranslations("auth");
  return (
    <Card className="w-full border-border bg-card shadow-sm">
      <CardBg />
      <CardHeader className="space-y-1.5 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-destructive/15 text-destructive">
          <XCircle className="size-5" aria-hidden="true" />
        </div>
        <CardTitle className="text-xl font-bold">
          {isError ? tAuth("verifyEmailErrorTitle") : tAuth("verifyEmailMissingTitle")}
        </CardTitle>
        <CardDescription>
          {isError ? tAuth("verifyEmailErrorDesc") : tAuth("verifyEmailMissingDesc")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ErrorBanner error={error} />
        <Link href={loginHref} className="block w-full">
          <Button type="button" className="w-full">
            {tAuth("backToLogin")}
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}

interface VerifyResendCardProps {
  isError: boolean;
  error: unknown;
  resent: boolean;
  resending: boolean;
  email: string;
  loginHref: Route;
  onSubmit: (e: React.FormEvent) => void;
}

function VerifyResendCard({
  isError,
  error,
  resent,
  resending,
  email,
  loginHref,
  onSubmit,
}: VerifyResendCardProps) {
  const tAuth = useTranslations("auth");
  return (
    <Card className="w-full border-border bg-card shadow-sm">
      <CardBg />
      <CardHeader className="space-y-1.5 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-muted text-foreground">
          {isError ? (
            <XCircle className="size-5 text-destructive" aria-hidden="true" />
          ) : (
            <Mail className="size-5 text-primary" aria-hidden="true" />
          )}
        </div>
        <CardTitle className="text-xl font-bold">
          {isError ? tAuth("verifyEmailErrorTitle") : tAuth("verifyEmailTitle")}
        </CardTitle>
        <CardDescription>
          {isError ? tAuth("verifyEmailErrorDesc") : tAuth("verifyEmailDescription")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ErrorBanner error={error} />

        {resent ? (
          <div className="flex items-center gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-xs text-success">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{tAuth("verificationEmailSent")}</span>
          </div>
        ) : null}

        <form onSubmit={onSubmit} className="space-y-3">
          <div className="space-y-1.5 text-start">
            <Label htmlFor="resend-email">{tAuth("email")}</Label>
            <Input
              id="resend-email"
              type="email"
              value={email}
              readOnly
              placeholder={tAuth("emailPlaceholder")}
              dir="ltr"
              required
            />
          </div>
          <Button type="submit" disabled={resending} className="w-full">
            {resending ? tAuth("resendingVerification") : tAuth("resendVerification")}
          </Button>
        </form>

        <Link href={loginHref} className="block w-full">
          <Button type="button" variant="ghost" className="w-full">
            {tAuth("backToLogin")}
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}

function useVerifyTokenState(token: string) {
  const [status, setStatus] = useState<"verifying" | "success" | "error" | "resend">(() =>
    token ? "verifying" : "resend",
  );
  const [tokenError, setTokenError] = useState<unknown>(null);

  useEffect(() => {
    if (!token) {
      return undefined;
    }

    let cancelled = false;
    void verifyEmailTokenSafe(token).then((result) => {
      if (cancelled) {
        return;
      }
      if (result.error) {
        setTokenError(result.error);
        setStatus("error");
      } else {
        setStatus("success");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return { status, tokenError };
}

function useVerifyIntentState(
  token: string,
  email: string,
  exp: string,
  sig: string,
): "checking" | "valid" | "invalid" {
  const shouldCheck = !token && isValidVerifyEmailParam(email) && Boolean(exp && sig);
  const [intentStatus, setIntentStatus] = useState<"checking" | "valid" | "invalid">(() =>
    shouldCheck ? "checking" : "invalid",
  );

  useEffect(() => {
    if (!shouldCheck) {
      return undefined;
    }

    let cancelled = false;
    void verifyEmailIntentSafe(email, exp, sig).then((valid) => {
      if (!cancelled) {
        setIntentStatus(valid ? "valid" : "invalid");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [shouldCheck, email, exp, sig]);

  return shouldCheck ? intentStatus : "invalid";
}

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const tAuth = useTranslations("auth");
  const tErrors = useTranslations("errors");
  const auth = useAuth();

  const token = searchParams.get("token")?.trim() ?? "";
  const safeRedirect = getSafeAuthContinuationRedirect(searchParams.get("redirect"));
  const initialEmail = searchParams.get("email")?.trim() ?? "";
  const intentExp = searchParams.get("exp")?.trim() ?? "";
  const intentSig = searchParams.get("sig")?.trim() ?? "";
  const rawQuery = searchParams.toString();
  const search = rawQuery ? `?${rawQuery}` : "";

  const { status, tokenError } = useVerifyTokenState(token);
  const intentStatus = useVerifyIntentState(token, initialEmail, intentExp, intentSig);
  const [resendError, setResendError] = useState<unknown>(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const view = deriveVerifyEmailViewModel({
    token,
    initialEmail,
    intentStatus,
    safeRedirect,
    search,
    status,
    tokenError,
    customResendEmail: null,
    isAuthenticated: auth.isAuthenticated,
    authLoading: auth.isLoading,
    mfaSetupRequired: auth.mfaSetupRequired,
    mfaChallengeRequired: auth.mfaChallengeRequired,
    membershipsCount: auth.memberships.length,
    sessionUser: auth.user,
  });

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    if (view.kind !== "resend") {
      return;
    }
    const cleanedEmail = view.email.trim();
    if (!cleanedEmail) {
      return;
    }

    setResendError(null);
    setResent(false);
    setResending(true);

    const result = await resendVerificationEmailSafe(cleanedEmail, safeRedirect, {
      exp: intentExp,
      sig: intentSig,
    });
    setResending(false);

    if (result.error) {
      setResendError(result.error);
      return;
    }
    setResent(true);
  }

  async function handleSignOutToVerify() {
    setSigningOut(true);
    await auth.logout(
      buildVerifyReturnPath(initialEmail, safeRedirect, { exp: intentExp, sig: intentSig }),
    );
  }

  switch (view.kind) {
    case "verifying":
      return <VerifyingSpinnerCard />;
    case "already_verified_token":
      return (
        <AlreadyVerifiedCard
          description={tErrors("emailAlreadyVerifiedDesc")}
          actionHref={view.actionHref}
          actionLabel={view.useContinueLabel ? tAuth("continueToApp") : tAuth("loginSubmit")}
        />
      );
    case "already_verified_session":
      return (
        <AlreadyVerifiedCard
          description={tAuth("alreadyVerifiedDesc", { email: view.email })}
          actionHref={view.actionHref}
          actionLabel={tAuth("continueToApp")}
        />
      );
    case "different_account":
      return (
        <DifferentAccountCard
          currentEmail={view.currentEmail}
          targetEmail={view.targetEmail}
          signingOut={signingOut}
          onSignOut={() => void handleSignOutToVerify()}
          continueHref={view.continueHref}
        />
      );
    case "success":
      return <VerifySuccessCard loginHref={view.loginHref} />;
    case "missing_params":
      return (
        <VerifyMissingParamsCard
          isError={view.isError}
          error={tokenError}
          loginHref={view.loginHref}
        />
      );
    case "resend":
      return (
        <VerifyResendCard
          isError={view.isError}
          error={resendError ?? tokenError}
          resent={resent}
          resending={resending}
          email={view.email}
          loginHref={view.loginHref}
          onSubmit={handleResend}
        />
      );
  }
}

export default function VerifyEmailPage() {
  return (
    <AuthCardShell>
      <Suspense fallback={null}>
        <VerifyEmailContent />
      </Suspense>
    </AuthCardShell>
  );
}
