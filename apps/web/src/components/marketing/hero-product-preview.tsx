"use client";

import { AtSign, CheckCircle2, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import React from "react";

/**
 * Theme-adaptive product hero: inbox + COD desk framed in soft primary atmosphere
 * so it stays coherent with the white/green brand (no black media poster).
 */
export function HeroProductPreview(): React.ReactElement {
  const t = useTranslations("marketing");

  return (
    <div className="relative mx-auto w-full max-w-[1120px] px-4 sm:px-8 lg:px-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-8 -top-10 -bottom-6 -z-10 rounded-lg bg-[radial-gradient(ellipse_at_center,color-mix(in_oklch,var(--primary)_22%,transparent),transparent_68%)] blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 -bottom-4 h-16 rounded-full bg-primary/15 blur-3xl"
      />

      <div className="overflow-hidden rounded-lg border border-primary/15 bg-card shadow-[0_28px_90px_-36px_color-mix(in_oklch,var(--primary)_55%,transparent)] ring-1 ring-primary/10">
        <div className="flex items-center gap-2 border-b border-border bg-gradient-to-b from-muted/55 to-muted/25 px-4 py-3">
          <span className="size-2.5 rounded-full bg-destructive/70" aria-hidden="true" />
          <span className="size-2.5 rounded-full bg-warning/80" aria-hidden="true" />
          <span className="size-2.5 rounded-full bg-success/80" aria-hidden="true" />
          <span className="ms-3 text-xs font-medium text-muted-foreground">
            {t("hero.previewWindowLabel")}
          </span>
        </div>

        <div className="grid min-h-[360px] grid-cols-1 bg-gradient-to-br from-background via-card to-primary/[0.04] md:grid-cols-[220px_1fr_240px]">
          <aside className="hidden border-e border-border bg-muted/25 p-3 md:block">
            <p className="mb-3 px-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t("hero.previewInboxLabel")}
            </p>
            <div className="space-y-1.5">
              <div className="rounded-lg border border-primary/25 bg-primary/10 px-3 py-2.5 shadow-xs">
                <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-foreground">
                  <AtSign className="size-3.5 text-primary" aria-hidden="true" />
                  {t("demo.customerName")}
                </div>
                <p className="truncate text-[11px] text-muted-foreground" dir="auto">
                  {t("demo.buyerMsg1")}
                </p>
              </div>
              <div className="rounded-lg px-3 py-2.5">
                <div className="mb-1 flex items-center gap-2 text-xs font-medium text-foreground/80">
                  <MessageCircle className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  Khaled A.
                </div>
                <p className="truncate text-[11px] text-muted-foreground">
                  {t("bento.cardTicketTag")}
                </p>
              </div>
            </div>
          </aside>

          <div className="flex flex-col gap-3 p-4 sm:p-5">
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <div>
                <p className="text-sm font-semibold text-foreground">{t("demo.customerName")}</p>
                <p className="text-xs text-muted-foreground">{t("demo.channelBadge")} · Ariana</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-1 text-[11px] font-medium text-success">
                <CheckCircle2 className="size-3" aria-hidden="true" />
                {t("hero.previewAiBadge")}
              </span>
            </div>

            <div
              dir="auto"
              className="max-w-[90%] rounded-lg border border-border bg-muted/45 px-3.5 py-2.5 text-start text-sm text-foreground"
            >
              {t("demo.buyerMsg1")}
            </div>
            <div
              dir="auto"
              className="ms-auto max-w-[90%] rounded-lg border border-primary/25 bg-primary/12 px-3.5 py-2.5 text-start text-sm text-foreground shadow-xs"
            >
              {t("demo.aiMsg1")}
            </div>
            <div
              dir="auto"
              className="max-w-[90%] rounded-lg border border-border bg-muted/45 px-3.5 py-2.5 text-start text-sm text-foreground"
            >
              {t("demo.buyerMsg2")}
            </div>
          </div>

          <aside className="border-t border-border bg-muted/20 p-4 md:border-s md:border-t-0">
            <p className="mb-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t("hero.previewOrderLabel")}
            </p>
            <div className="space-y-3 rounded-lg border border-primary/15 bg-card p-3 shadow-xs">
              <div>
                <p className="text-[11px] text-muted-foreground">{t("demo.variantLabel")}</p>
                <p className="text-sm font-medium text-foreground">{t("demo.variantValue")}</p>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <span className="text-xs text-muted-foreground">{t("demo.totalLabel")}</span>
                <span className="text-base font-semibold text-primary">{t("demo.totalValue")}</span>
              </div>
              <div className="rounded-lg bg-success/12 px-2.5 py-2 text-center text-xs font-medium text-success">
                {t("demo.orderStatusPending")}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
