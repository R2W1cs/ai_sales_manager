"use client";

import { AlertCircle, Check, Copy, Loader2, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import React, { useRef, useState } from "react";

import { InviteEmailStatusAlert } from "@/components/operator/invite-email-status-alert";
import {
  type IdempotencyRecord,
  formatRoleLabel,
  reissueOwnerInviteSafe,
  resolveIdempotencyKey,
} from "@/components/operator/operator-helpers";
import { useCopyWithFeedback } from "@/components/operator/use-copy-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PlatformPendingInvitationDto, ReissueOwnerInvitationResponse } from "@app/shared";

function ReissueOwnerInviteForm({
  businessId,
  initialEmail,
  onReissued,
}: {
  businessId: string;
  initialEmail: string;
  onReissued: () => void;
}): React.ReactElement {
  const t = useTranslations("operator");
  const [ownerEmailInput, setOwnerEmailInput] = useState(initialEmail);
  const [reissuing, setReissuing] = useState(false);
  const [reissueError, setReissueError] = useState<string | null>(null);
  const [reissueResult, setReissueResult] = useState<ReissueOwnerInvitationResponse | null>(null);
  const idempotencyRef = useRef<IdempotencyRecord | null>(null);

  async function handleReissueSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const normalized = ownerEmailInput.trim().toLowerCase();
    if (!normalized) return;

    const resolved = resolveIdempotencyKey(idempotencyRef.current, normalized, "operator-reissue");
    idempotencyRef.current = resolved.record;

    setReissueError(null);
    setReissuing(true);
    const result = await reissueOwnerInviteSafe(
      businessId,
      normalized,
      resolved.key,
      t("reissueError"),
    );
    setReissuing(false);

    if (result.error) {
      setReissueError(result.error);
      return;
    }
    if (result.data) {
      setReissueResult(result.data);
      idempotencyRef.current = null;
      onReissued();
    }
  }

  return (
    <form
      onSubmit={(e) => void handleReissueSubmit(e)}
      className="mt-4 space-y-3 border-t border-border pt-4"
      data-testid="reissue-owner-invite-form"
    >
      <div className="space-y-1.5 text-start">
        <Label htmlFor="reissue-owner-email">{t("reissueOwnerLabel")}</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id="reissue-owner-email"
            data-testid="reissue-owner-email-input"
            type="email"
            dir="ltr"
            value={ownerEmailInput}
            onChange={(e) => setOwnerEmailInput(e.target.value)}
            placeholder={t("ownerEmailPlaceholder")}
            required
            disabled={reissuing}
            className="min-w-60 flex-1"
          />
          <Button
            type="submit"
            data-testid="reissue-owner-submit-button"
            disabled={reissuing || !ownerEmailInput.trim()}
          >
            {reissuing ? (
              <>
                <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
                <span>{t("reissuing")}</span>
              </>
            ) : (
              <>
                <Send className="me-1.5 size-4" aria-hidden="true" />
                <span>{t("reissueOwnerSubmit")}</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {reissueError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{reissueError}</span>
        </div>
      ) : null}

      {reissueResult ? (
        <InviteEmailStatusAlert
          emailSent={reissueResult.emailSent}
          email={reissueResult.invitation.email}
        />
      ) : null}
    </form>
  );
}

export function PendingInvitationsCard({
  businessId,
  pendingInvitations,
  hasActiveOwner,
  onReissued,
}: {
  businessId: string;
  pendingInvitations: PlatformPendingInvitationDto[];
  hasActiveOwner: boolean;
  onReissued: () => void;
}): React.ReactElement {
  const t = useTranslations("operator");
  const tRoles = useTranslations("roles");
  const { copiedKey, copyText } = useCopyWithFeedback();
  const pendingOwnerEmail = pendingInvitations.find((inv) => inv.role === "owner")?.email ?? "";

  return (
    <section className="rounded-lg border border-border bg-card p-4 shadow-xs">
      <div className="mb-3">
        <h2 className="text-sm font-semibold">{t("pendingInvitationsTitle")}</h2>
        <p className="text-xs text-muted-foreground">{t("pendingInvitationsDesc")}</p>
      </div>

      {pendingInvitations.length > 0 ? (
        <ul className="divide-y divide-border rounded-md border border-border">
          {pendingInvitations.map((inv) => {
            const isCopied = copiedKey === inv.id;
            return (
              <li
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{inv.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatRoleLabel(tRoles, inv.role)} ·{" "}
                    {t("expiresOn", { date: inv.expiresAt.slice(0, 10) })}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid={`copy-invite-${inv.id}`}
                  onClick={() => void copyText(inv.id, inv.inviteUrl)}
                >
                  {isCopied ? (
                    <>
                      <Check className="me-1.5 size-3.5 text-success" aria-hidden="true" />
                      <span>{t("copied")}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="me-1.5 size-3.5" aria-hidden="true" />
                      <span>{t("copyLink")}</span>
                    </>
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noPendingInvitations")}</p>
      )}

      {!hasActiveOwner ? (
        <ReissueOwnerInviteForm
          key={pendingOwnerEmail || "empty"}
          businessId={businessId}
          initialEmail={pendingOwnerEmail}
          onReissued={onReissued}
        />
      ) : null}
    </section>
  );
}
