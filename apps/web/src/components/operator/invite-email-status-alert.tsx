"use client";

import { CheckCircle2, MailWarning } from "lucide-react";
import { useTranslations } from "next-intl";
import React from "react";

export function InviteEmailStatusAlert({
  emailSent,
  email,
}: {
  emailSent: boolean;
  email: string;
}): React.ReactElement {
  const t = useTranslations("operator");

  return (
    <div
      className={
        emailSent
          ? "flex items-start gap-2.5 rounded-md border border-success/30 bg-success/10 p-3 text-xs text-success"
          : "flex items-start gap-2.5 rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-warning"
      }
    >
      {emailSent ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      ) : (
        <MailWarning className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      )}
      <span>{emailSent ? t("emailSentNotice", { email }) : t("emailNotSentNotice")}</span>
    </div>
  );
}
