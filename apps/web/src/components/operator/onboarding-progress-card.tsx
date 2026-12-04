"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { useTranslations } from "next-intl";
import React from "react";

import { cn } from "@/lib/utils";
import type { PlatformOnboardingSummaryDto } from "@app/shared";

const ONBOARDING_MILESTONES: { key: keyof PlatformOnboardingSummaryDto; labelKey: string }[] = [
  { key: "businessCreated", labelKey: "stepBusinessCreated" },
  { key: "productsImported", labelKey: "stepProductsImported" },
  { key: "aiConfigured", labelKey: "stepAiConfigured" },
  { key: "channelConnected", labelKey: "stepChannelConnected" },
  { key: "playgroundPassed", labelKey: "stepPlaygroundPassed" },
  { key: "aiActivated", labelKey: "stepAiActivated" },
];

export function OnboardingProgressCard({
  onboarding,
}: {
  onboarding: PlatformOnboardingSummaryDto;
}): React.ReactElement {
  const t = useTranslations("operator");

  return (
    <section className="rounded-lg border border-border bg-card p-4 shadow-xs">
      <h2 className="mb-3 text-sm font-semibold">{t("onboardingProgressTitle")}</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ONBOARDING_MILESTONES.map((step) => {
          const done = Boolean(onboarding[step.key]);
          return (
            <div
              key={step.key}
              className={cn(
                "flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium",
                done
                  ? "border-success/30 bg-success/10 text-success"
                  : "border-border bg-muted/40 text-muted-foreground",
              )}
            >
              {done ? (
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <Circle className="size-4 shrink-0" aria-hidden="true" />
              )}
              <span>{t(step.labelKey)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
