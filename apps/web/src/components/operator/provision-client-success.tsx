"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react";
import { ArrowRight, Check, Copy } from "lucide-react";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import React from "react";

import { InviteEmailStatusAlert } from "@/components/operator/invite-email-status-alert";
import { useCopyWithFeedback } from "@/components/operator/use-copy-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProvisionBusinessResponse } from "@app/shared";

export function ProvisionClientSuccess({
  provisioned,
  onOnboardAnother,
  onClose,
}: {
  provisioned: ProvisionBusinessResponse;
  onOnboardAnother: () => void;
  onClose: () => void;
}): React.ReactElement {
  const t = useTranslations("operator");
  const router = useRouter();
  const { copiedKey, copyText } = useCopyWithFeedback();
  const isCopied = copiedKey === "provision-invite";

  return (
    <div className="space-y-4" data-testid="provision-success-panel">
      <DialogPrimitive.Description className="text-xs text-muted-foreground">
        {t("provisionSuccessDesc", {
          name: provisioned.business.name,
          email: provisioned.invitation.email,
        })}
      </DialogPrimitive.Description>

      <InviteEmailStatusAlert
        emailSent={provisioned.emailSent}
        email={provisioned.invitation.email}
      />

      <div className="space-y-1.5 text-start">
        <Label htmlFor="provision-invite-url">{t("inviteLinkLabel")}</Label>
        <div className="flex items-center gap-2">
          <Input
            id="provision-invite-url"
            data-testid="provision-invite-url"
            readOnly
            value={provisioned.inviteUrl}
            dir="ltr"
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            type="button"
            variant="outline"
            data-testid="copy-invite-link-button"
            onClick={() => void copyText("provision-invite", provisioned.inviteUrl)}
            className="shrink-0"
          >
            {isCopied ? (
              <>
                <Check className="me-1.5 size-4 text-success" aria-hidden="true" />
                <span>{t("copied")}</span>
              </>
            ) : (
              <>
                <Copy className="me-1.5 size-4" aria-hidden="true" />
                <span>{t("copyLink")}</span>
              </>
            )}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{t("inviteLinkHint")}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onOnboardAnother}>
          {t("onboardAnother")}
        </Button>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("close")}
          </Button>
          <Button
            type="button"
            data-testid="view-provisioned-business-button"
            onClick={() => {
              const targetId = provisioned.business.id;
              onClose();
              router.push(`/operator/businesses/${targetId}` as Route);
            }}
          >
            <span>{t("openBusinessDetail")}</span>
            <ArrowRight className="ms-1.5 size-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
