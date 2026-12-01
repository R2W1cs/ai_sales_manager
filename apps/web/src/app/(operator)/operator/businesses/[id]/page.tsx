"use client";

import { ArrowLeft } from "lucide-react";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useEffect, useState } from "react";

import { OnboardingProgressCard } from "@/components/operator/onboarding-progress-card";
import { formatRoleLabel } from "@/components/operator/operator-helpers";
import { PendingInvitationsCard } from "@/components/operator/pending-invitations-card";
import { apiClient } from "@/lib/api-client";
import type { PlatformOnboardingSummaryDto, PlatformPendingInvitationDto } from "@app/shared";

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
  members: { name: string; email: string; role: string }[];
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
        <MembersList members={detail.members} />
        <ChannelsList channels={detail.channels} />
      </section>

      <RecentConversationsList conversations={detail.recentConversations} />
    </>
  );
}

function MembersList({ members }: { members: BusinessDetail["members"] }): React.ReactElement {
  const t = useTranslations("operator");
  const tRoles = useTranslations("roles");
  return (
    <div>
      <h2 className="mb-2 text-sm font-semibold">{t("members")}</h2>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {members.map((member) => (
          <li key={member.email} className="px-3 py-2 text-sm">
            <p className="font-medium">{member.name}</p>
            <p className="text-xs text-muted-foreground">
              {member.email} · {formatRoleLabel(tRoles, member.role)}
            </p>
          </li>
        ))}
        {members.length === 0 ? (
          <li className="px-3 py-3 text-sm text-muted-foreground">{t("empty")}</li>
        ) : null}
      </ul>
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
