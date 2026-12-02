"use client";

import { Check, Copy, KeyRound, Laptop, Loader2, LogOut, ShieldCheck } from "lucide-react";
import type { Route } from "next";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Stack } from "@/components/ui/stack";
import { authClient } from "@/lib/auth-client";

interface ActiveSessionRow {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  expiresAt: string | Date;
  updatedAt?: string | Date;
}

export interface SettingsSecurityTabProps {
  twoFactorEnabledOverride?: boolean;
}

function formatSessionDate(value: string | Date, locale: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function ChangePasswordCard(): React.ReactElement {
  const t = useTranslations("settings");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);

    if (newPassword.length < 10) {
      setErrorMessage(t("securityPasswordTooShort"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage(t("securityPasswordMismatch"));
      return;
    }

    setSubmitting(true);
    void authClient
      .changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      })
      .then((result) => {
        if (result.error) {
          const message = result.error.message || t("securityPasswordChangeError");
          setErrorMessage(message);
          toast.error(message);
          return;
        }
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        toast.success(t("securityPasswordChanged"));
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : t("securityPasswordChangeError");
        setErrorMessage(message);
        toast.error(message);
      })
      .finally(() => {
        setSubmitting(false);
      });
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="size-4 text-primary" aria-hidden="true" />
          <span>{t("securityChangePasswordTitle")}</span>
        </CardTitle>
        <CardDescription className="text-start">{t("securityChangePasswordDesc")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 text-start">
              <Label htmlFor="security-current-password">{t("securityCurrentPassword")}</Label>
              <Input
                id="security-current-password"
                type="password"
                autoComplete="current-password"
                dir="auto"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5 text-start">
              <Label htmlFor="security-new-password">{t("securityNewPassword")}</Label>
              <Input
                id="security-new-password"
                type="password"
                autoComplete="new-password"
                dir="auto"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={10}
                required
              />
            </div>

            <div className="space-y-1.5 text-start">
              <Label htmlFor="security-confirm-password">{t("securityConfirmPassword")}</Label>
              <Input
                id="security-confirm-password"
                type="password"
                autoComplete="new-password"
                dir="auto"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={10}
                required
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Checkbox
              id="security-revoke-others"
              checked={revokeOtherSessions}
              onCheckedChange={(checked) => setRevokeOtherSessions(Boolean(checked))}
            />
            <Label htmlFor="security-revoke-others" className="text-xs font-normal text-foreground">
              {t("securityRevokeOthersOnChange")}
            </Label>
          </div>

          {errorMessage ? (
            <p className="text-start text-xs text-destructive" role="alert">
              {errorMessage}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={submitting} size="sm">
              {submitting ? (
                <>
                  <Loader2 className="me-2 size-3.5 animate-spin" aria-hidden="true" />
                  <span>{t("securityUpdatingPassword")}</span>
                </>
              ) : (
                <span>{t("securityUpdatePassword")}</span>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ActiveSessionsCard({
  currentSessionId,
}: {
  currentSessionId?: string;
}): React.ReactElement {
  const t = useTranslations("settings");
  const locale = useLocale();
  const [sessions, setSessions] = useState<ActiveSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [revokingToken, setRevokingToken] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    authClient
      .listSessions()
      .then((result) => {
        if (cancelled) return;
        if (result.error) {
          setErrorMessage(result.error.message || t("securitySessionsLoadError"));
          return;
        }
        setErrorMessage(null);
        setSessions(Array.isArray(result.data) ? (result.data as ActiveSessionRow[]) : []);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : t("securitySessionsLoadError"));
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [reloadNonce, t]);

  function handleRevokeSession(token: string): void {
    setRevokingToken(token);
    void authClient
      .revokeSession({ token })
      .then((result) => {
        if (result.error) {
          toast.error(result.error.message || t("securitySessionRevokeError"));
          return;
        }
        toast.success(t("securitySessionRevoked"));
        setLoading(true);
        setReloadNonce((prev) => prev + 1);
      })
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : t("securitySessionRevokeError"));
      })
      .finally(() => {
        setRevokingToken(null);
      });
  }

  function handleRevokeOtherSessions(): void {
    setRevokingOthers(true);
    void authClient
      .revokeOtherSessions()
      .then((result) => {
        if (result.error) {
          toast.error(result.error.message || t("securitySessionRevokeError"));
          return;
        }
        toast.success(t("securityOtherSessionsRevoked"));
        setLoading(true);
        setReloadNonce((prev) => prev + 1);
      })
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : t("securitySessionRevokeError"));
      })
      .finally(() => {
        setRevokingOthers(false);
      });
  }

  const otherSessionsExist = sessions.some((session) => session.id !== currentSessionId);

  return (
    <Card className="border-border bg-card">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Laptop className="size-4 text-primary" aria-hidden="true" />
            <span>{t("securitySessionsTitle")}</span>
          </CardTitle>
          <CardDescription className="text-start">{t("securitySessionsDesc")}</CardDescription>
        </div>
        {otherSessionsExist ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={revokingOthers}
            onClick={handleRevokeOtherSessions}
          >
            {revokingOthers ? (
              <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="me-1.5 size-3.5" aria-hidden="true" />
            )}
            <span>{t("securityRevokeOtherSessions")}</span>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2" aria-label={t("securitySessionsLoading")}>
            <Skeleton className="h-14 w-full rounded-md" />
            <Skeleton className="h-14 w-full rounded-md" />
          </div>
        ) : errorMessage ? (
          <p className="text-start text-xs text-destructive" role="alert">
            {errorMessage}
          </p>
        ) : sessions.length === 0 ? (
          <p className="text-start text-xs text-muted-foreground">{t("securitySessionsEmpty")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {sessions.map((session) => {
              const isCurrent = Boolean(currentSessionId && session.id === currentSessionId);
              const isRevoking = revokingToken === session.token;
              return (
                <li
                  key={session.id}
                  className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5 text-start">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-xs font-medium text-foreground">
                        {session.userAgent || t("securityUnknownDevice")}
                      </span>
                      {isCurrent ? (
                        <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
                          {t("securityCurrentSession")}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {session.ipAddress || t("securityIpUnknown")} ·{" "}
                      {t("securityExpiresOn", {
                        date: formatSessionDate(session.expiresAt, locale),
                      })}
                    </p>
                  </div>
                  {!isCurrent ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isRevoking}
                      onClick={() => handleRevokeSession(session.token)}
                      className="shrink-0 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      {isRevoking ? t("securityRevokingSession") : t("securityRevokeSession")}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function TwoFactorBackupCodesCard({
  twoFactorEnabled,
}: {
  twoFactorEnabled: boolean;
}): React.ReactElement {
  const t = useTranslations("settings");
  const [password, setPassword] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleGenerateBackupCodes(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    void authClient.twoFactor
      .generateBackupCodes({ password })
      .then((result) => {
        if (result.error || !result.data?.backupCodes) {
          const message = result.error?.message || t("securityBackupCodesError");
          setErrorMessage(message);
          toast.error(message);
          return;
        }

        setBackupCodes(result.data.backupCodes);
        setPassword("");
        toast.success(t("securityBackupCodesReady"));
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : t("securityBackupCodesError");
        setErrorMessage(message);
        toast.error(message);
      })
      .finally(() => {
        setSubmitting(false);
      });
  }

  async function handleCopyAll(): Promise<void> {
    if (!backupCodes) return;
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      setCopied(true);
      toast.success(t("securityBackupCodesCopied"));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            <span>{t("securityMfaTitle")}</span>
          </CardTitle>
          <CardDescription className="text-start">{t("securityMfaDesc")}</CardDescription>
        </div>
        <span
          className={`w-fit rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
            twoFactorEnabled ? "bg-success/10 text-success" : "bg-primary/10 text-primary"
          }`}
        >
          {twoFactorEnabled
            ? t("securityMfaStatusEnabled")
            : `${t("securityMfaStatusDisabled")} · ${t("securityMfaRecommendedBadge")}`}
        </span>
      </CardHeader>
      <CardContent className="space-y-4">
        {!twoFactorEnabled ? (
          <Link
            href={"/2fa/setup" as Route}
            className={buttonVariants({ size: "sm", variant: "outline" })}
          >
            {t("securityMfaSetupAction")}
          </Link>
        ) : (
          <form onSubmit={handleGenerateBackupCodes} className="space-y-3">
            <p className="text-start text-xs text-muted-foreground">
              {t("securityRegenerateBackupCodesDesc")}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1.5 text-start">
                <Label htmlFor="security-backup-password">{t("securityCurrentPassword")}</Label>
                <Input
                  id="security-backup-password"
                  type="password"
                  autoComplete="current-password"
                  dir="auto"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
              <Button type="submit" size="sm" variant="outline" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    <span>{t("securityRegeneratingBackupCodes")}</span>
                  </>
                ) : (
                  <span>{t("securityRegenerateBackupCodesButton")}</span>
                )}
              </Button>
            </div>

            {errorMessage ? (
              <p className="text-start text-xs text-destructive" role="alert">
                {errorMessage}
              </p>
            ) : null}

            {backupCodes ? (
              <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-start text-xs font-medium text-foreground">
                    {t("securityBackupCodesReady")}
                  </p>
                  <Button type="button" size="sm" variant="ghost" onClick={handleCopyAll}>
                    {copied ? (
                      <Check className="me-1 size-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="me-1 size-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {copied ? t("securityBackupCodesCopied") : t("securityBackupCodesCopyAll")}
                    </span>
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" dir="ltr">
                  {backupCodes.map((code) => (
                    <code
                      key={code}
                      className="rounded-sm border border-border bg-background px-2 py-1 text-center font-mono text-xs text-foreground"
                    >
                      {code}
                    </code>
                  ))}
                </div>
              </div>
            ) : null}
          </form>
        )}
      </CardContent>
    </Card>
  );
}

export function SettingsSecurityTab({
  twoFactorEnabledOverride,
}: SettingsSecurityTabProps): React.ReactElement {
  const { data: sessionData } = authClient.useSession();
  const currentSessionId = sessionData?.session?.id;
  const twoFactorEnabled = twoFactorEnabledOverride ?? Boolean(sessionData?.user?.twoFactorEnabled);

  return (
    <Stack direction="column" size="lg" className="w-full" data-testid="settings-security-tab">
      <ChangePasswordCard />
      <ActiveSessionsCard currentSessionId={currentSessionId} />
      <TwoFactorBackupCodesCard twoFactorEnabled={twoFactorEnabled} />
    </Stack>
  );
}
