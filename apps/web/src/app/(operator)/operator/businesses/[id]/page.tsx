"use client";

import { ArrowLeft, ShieldAlert } from "lucide-react";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import { toast } from "sonner";

import { OnboardingProgressCard } from "@/components/operator/onboarding-progress-card";
import { formatRoleLabel } from "@/components/operator/operator-helpers";
import { PendingInvitationsCard } from "@/components/operator/pending-invitations-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogHeader,
  DialogPopup,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import type { PlatformOnboardingSummaryDto, PlatformPendingInvitationDto } from "@app/shared";

interface BusinessMemberDetail {
  userId?: string;
  name: string;
  email: string;
  role: string;
  twoFactorEnabled?: boolean;
}

interface BusinessDetail {
  id: string;
  name: string;
  industry: string;
  country: string;
  currency: string;
  language: string;
  timezone: string;
  planName: string | null;
  subscriptionStatus: string | null;
  counts: {
    products: number;
    customers: number;
    conversations: number;
    orders: number;
  };
  onboarding: PlatformOnboardingSummaryDto | null;
  members: BusinessMemberDetail[];
  pendingInvitations: PlatformPendingInvitationDto[];
  channels: { channel: string; displayName: string | null; status: string }[];
  recentConversations: {
    id: string;
    customerName: string | null;
    source: string;
    status: string;
    preview: string | null;
    lastMessageAt: string | null;
  }[];
}

export default function OperatorBusinessPage(): React.ReactElement {
  const t = useTranslations("operator");
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<BusinessDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!params.id) return;
    let cancelled = false;
    apiClient
      .get<BusinessDetail>(`/api/v1/platform/businesses/${params.id}`)
      .then((row) => {
        if (cancelled) return;
        setDetail(row);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t("loadError"));
      });
    return () => {
      cancelled = true;
    };
  }, [params.id, t, reloadNonce]);

  return (
    <div className="space-y-6">
      <Link
        href={"/operator" as Route}
        className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        <span>{t("back")}</span>
      </Link>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!detail && !error ? <p className="text-sm text-muted-foreground">{t("loading")}</p> : null}
      {detail ? (
        <BusinessDetailContent detail={detail} onReissued={() => setReloadNonce((n) => n + 1)} />
      ) : null}
    </div>
  );
}

function BusinessDetailContent({
  detail,
  onReissued,
}: {
  detail: BusinessDetail;
  onReissued: () => void;
}): React.ReactElement {
  const t = useTranslations("operator");
  const hasActiveOwner = detail.members.some((m) => m.role === "owner");
  const planLine = detail.planName ?? t("noPlan");
  const subscriptionSuffix = detail.subscriptionStatus ? ` · ${detail.subscriptionStatus}` : "";

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{detail.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {detail.industry} · {detail.country} · {detail.currency} · {detail.language} ·{" "}
          {detail.timezone}
        </p>
        <p className="mt-1 text-sm">
          {planLine}
          {subscriptionSuffix}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Mini label={t("products")} value={detail.counts.products} />
        <Mini label={t("customers")} value={detail.counts.customers} />
        <Mini label={t("statConversations")} value={detail.counts.conversations} />
        <Mini label={t("orders")} value={detail.counts.orders} />
      </div>

      {detail.onboarding ? <OnboardingProgressCard onboarding={detail.onboarding} /> : null}

      <PendingInvitationsCard
        businessId={detail.id}
        pendingInvitations={detail.pendingInvitations}
        hasActiveOwner={hasActiveOwner}
        onReissued={onReissued}
      />

      <section className="grid gap-6 lg:grid-cols-2">
        <MembersList businessId={detail.id} members={detail.members} onMfaReset={onReissued} />
        <ChannelsList channels={detail.channels} />
      </section>

      <RecentConversationsList conversations={detail.recentConversations} />
    </>
  );
}

function MembersList({
  businessId,
  members,
  onMfaReset,
}: {
  businessId: string;
  members: BusinessDetail["members"];
  onMfaReset: () => void;
}): React.ReactElement {
  const t = useTranslations("operator");
  const tRoles = useTranslations("roles");
  const [selectedMember, setSelectedMember] = useState<BusinessMemberDetail | null>(null);
  const [reason, setReason] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function openResetDialog(member: BusinessMemberDetail): void {
    setSelectedMember(member);
    setReason("");
    setErrorMessage(null);
  }

  function handleConfirmReset(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!selectedMember?.userId) return;

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setErrorMessage(t("resetMfaReasonTooShort"));
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    void apiClient
      .post<{ sessionsRevoked: number }>(
        `/api/v1/platform/businesses/${businessId}/members/${selectedMember.userId}/mfa/reset`,
        { reason: trimmedReason },
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      )
      .then((response) => {
        toast.success(t("resetMfaSuccess", { count: response.sessionsRevoked }));
        setSelectedMember(null);
        setReason("");
        onMfaReset();
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : t("resetMfaError");
        setErrorMessage(message);
        toast.error(message);
      })
      .finally(() => {
        setSubmitting(false);
      });
  }

  return (
    <div>
      <h2 className="mb-2 text-sm font-semibold">{t("members")}</h2>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {members.map((member) => (
          <li
            key={member.userId ?? member.email}
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{member.name}</p>
                {member.twoFactorEnabled === true ? (
                  <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
                    {t("mfaEnabledBadge")}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                {member.email} · {formatRoleLabel(tRoles, member.role)}
              </p>
            </div>
            {member.twoFactorEnabled === true && member.userId ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => openResetDialog(member)}
                className="border-destructive/40 text-destructive hover:bg-destructive/10"
              >
                {t("resetMfaButton")}
              </Button>
            ) : null}
          </li>
        ))}
        {members.length === 0 ? (
          <li className="px-3 py-3 text-sm text-muted-foreground">{t("empty")}</li>
        ) : null}
      </ul>

      <Dialog
        open={Boolean(selectedMember)}
        onOpenChange={(open) => {
          if (!open) setSelectedMember(null);
        }}
      >
        <DialogPortal>
          <DialogBackdrop />
          <DialogPopup className="w-[min(92vw,28rem)]">
            <DialogHeader className="mb-3 pb-2.5">
              <DialogTitle className="text-sm">
                <ShieldAlert className="size-4 text-destructive" aria-hidden="true" />
                <span>{t("resetMfaTitle", { name: selectedMember?.name ?? "" })}</span>
              </DialogTitle>
              <DialogClose aria-label={t("close")} className="size-7" />
            </DialogHeader>

            <form onSubmit={handleConfirmReset} className="space-y-4">
              <p className="text-start text-xs text-muted-foreground">
                {t("resetMfaDescription", { email: selectedMember?.email ?? "" })}
              </p>

              <div className="space-y-1.5 text-start">
                <Label htmlFor="mfa-reset-reason">{t("resetMfaReasonLabel")}</Label>
                <Input
                  id="mfa-reset-reason"
                  dir="auto"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder={t("resetMfaReasonPlaceholder")}
                  minLength={5}
                  maxLength={500}
                  required
                />
              </div>

              {errorMessage ? (
                <p className="text-start text-xs text-destructive" role="alert">
                  {errorMessage}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={() => setSelectedMember(null)}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit" variant="destructive" size="sm" disabled={submitting}>
                  {submitting ? t("resetMfaSubmitting") : t("resetMfaConfirm")}
                </Button>
              </div>
            </form>
          </DialogPopup>
        </DialogPortal>
      </Dialog>
    </div>
  );
}

function ChannelsList({ channels }: { channels: BusinessDetail["channels"] }): React.ReactElement {
  const t = useTranslations("operator");
  return (
    <div>
      <h2 className="mb-2 text-sm font-semibold">{t("colChannels")}</h2>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {channels.map((channel) => {
          const displaySuffix = channel.displayName ? ` · ${channel.displayName}` : "";
          return (
            <li
              key={`${channel.channel}-${channel.displayName ?? ""}`}
              className="px-3 py-2 text-sm"
            >
              {channel.channel}
              {displaySuffix} · {channel.status}
            </li>
          );
        })}
        {channels.length === 0 ? (
          <li className="px-3 py-3 text-sm text-muted-foreground">{t("noChannels")}</li>
        ) : null}
      </ul>
    </div>
  );
}

function RecentConversationsList({
  conversations,
}: {
  conversations: BusinessDetail["recentConversations"];
}): React.ReactElement {
  const t = useTranslations("operator");
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">{t("recent")}</h2>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {conversations.map((conversation) => (
          <li key={conversation.id} className="px-3 py-2 text-sm">
            <p className="font-medium">
              {conversation.customerName ?? t("visitor")} · {conversation.source} ·{" "}
              {conversation.status}
            </p>
            <p className="text-xs text-muted-foreground">{conversation.preview ?? "—"}</p>
          </li>
        ))}
        {conversations.length === 0 ? (
          <li className="px-3 py-3 text-sm text-muted-foreground">{t("empty")}</li>
        ) : null}
      </ul>
    </section>
  );
}

function Mini({ label, value }: { label: string; value: number }): React.ReactElement {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
