"use client";

import {
  ArrowRight,
  CheckCircle2,
  Flame,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  ThermometerSun,
  UserCheck,
  Wrench,
} from "lucide-react";
import { useTranslations } from "next-intl";
import React, { useState } from "react";

import { cn } from "@/lib/utils";

type DemoScenario = "purchase" | "handoff";

function PurchaseConversation({
  t,
}: {
  t: ReturnType<typeof useTranslations<"marketing">>;
}): React.ReactElement {
  return (
    <div className="space-y-4">
      <div className="flex justify-start">
        <div
          dir="auto"
          className="max-w-[85%] rounded-lg border border-border/70 bg-background/70 px-4 py-3 text-start text-sm leading-relaxed text-foreground"
        >
          {t("demo.buyerMsg1")}
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Wrench className="size-3.5 text-primary" aria-hidden="true" />
        <code className="font-mono text-xs">{t("demo.toolStock")}</code>
      </div>

      <div className="flex justify-end">
        <div
          dir="auto"
          className="max-w-[85%] rounded-lg border border-primary/25 bg-primary/10 px-4 py-3 text-start text-sm leading-relaxed text-foreground"
        >
          {t("demo.aiMsg1")}
        </div>
      </div>

      <div className="flex justify-start">
        <div
          dir="auto"
          className="max-w-[85%] rounded-lg border border-border/70 bg-background/70 px-4 py-3 text-start text-sm leading-relaxed text-foreground"
        >
          {t("demo.buyerMsg2")}
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Wrench className="size-3.5 text-primary" aria-hidden="true" />
        <code className="font-mono text-xs">{t("demo.toolOrder")}</code>
      </div>

      <div className="flex justify-end">
        <div
          dir="auto"
          className="max-w-[85%] rounded-lg border border-primary/25 bg-primary/10 px-4 py-3 text-start text-sm leading-relaxed text-foreground"
        >
          {t("demo.aiMsg2")}
        </div>
      </div>
    </div>
  );
}

function HandoffConversation({
  t,
}: {
  t: ReturnType<typeof useTranslations<"marketing">>;
}): React.ReactElement {
  return (
    <div className="space-y-4">
      <div className="flex justify-start">
        <div
          dir="auto"
          className="max-w-[85%] rounded-lg border border-border/70 bg-background/70 px-4 py-3 text-start text-sm leading-relaxed text-foreground"
        >
          {t("demo.handoffBuyerMsg1")}
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Wrench className="size-3.5 text-warning" aria-hidden="true" />
        <code className="font-mono text-xs">{t("demo.toolHandoff")}</code>
      </div>

      <div className="flex justify-end">
        <div
          dir="auto"
          className="max-w-[85%] rounded-lg border border-border bg-muted/60 px-4 py-3 text-start text-sm leading-relaxed text-foreground"
        >
          {t("demo.handoffAiMsg1")}
        </div>
      </div>

      <div className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-start">
        <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-warning">
          <UserCheck className="size-4" aria-hidden="true" />
          <span>{t("demo.handoffBriefingTitle")}</span>
        </div>
        <p className="text-xs leading-relaxed text-foreground/85">
          {t("demo.handoffBriefingDesc")}
        </p>
      </div>
    </div>
  );
}

function ArchitectureFlowStrip({
  t,
}: {
  t: ReturnType<typeof useTranslations<"marketing">>;
}): React.ReactElement {
  const inputs = [
    t("demo.flowInput1"),
    t("demo.flowInput2"),
    t("demo.flowInput3"),
    t("demo.flowInput4"),
    t("demo.flowInput5"),
  ] as const;

  const outcomes = [
    t("demo.flowOut1"),
    t("demo.flowOut2"),
    t("demo.flowOut3"),
    t("demo.flowOut4"),
  ] as const;

  return (
    <div className="mt-6 grid grid-cols-1 items-center gap-4 rounded-lg border border-border bg-card p-5 lg:grid-cols-12">
      <div className="text-start lg:col-span-5">
        <div className="mb-2.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          {t("demo.flowInputsLabel")}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {inputs.map((item) => (
            <span
              key={item}
              className="rounded-full border border-border bg-background/80 px-3 py-1 text-xs text-foreground/85"
            >
              {item}
            </span>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 lg:col-span-2">
        <ArrowRight
          className="hidden size-4 text-muted-foreground lg:block rtl:rotate-180"
          aria-hidden="true"
        />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary">
          <Sparkles className="size-3.5" aria-hidden="true" />
          <span>{t("demo.flowEngineLabel")}</span>
        </span>
        <ArrowRight
          className="hidden size-4 text-muted-foreground lg:block rtl:rotate-180"
          aria-hidden="true"
        />
      </div>

      <div className="text-start lg:col-span-5">
        <div className="mb-2.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          {t("demo.flowOutcomesLabel")}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {outcomes.map((item) => (
            <span
              key={item}
              className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary"
            >
              {item}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function InteractiveChatDemo(): React.ReactElement {
  const t = useTranslations("marketing");
  const [scenario, setScenario] = useState<DemoScenario>("purchase");
  const isPurchase = scenario === "purchase";

  return (
    <section id="demo" className="mx-auto w-full max-w-[1100px] px-4 py-14 sm:px-7 sm:py-20">
      <div className="mb-10 flex flex-col items-center text-center">
        <span className="mb-3 text-xs font-medium tracking-widest text-muted-foreground uppercase">
          {t("demo.eyebrow")}
        </span>
        <h2 className="max-w-[780px] text-[clamp(26px,3.2vw,42px)] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
          {t("demo.title")}
        </h2>
        <p className="mt-4 max-w-[580px] text-base leading-relaxed text-muted-foreground">
          {t("demo.subtitle")}
        </p>

        <div
          role="tablist"
          aria-label={t("demo.eyebrow")}
          className="mt-7 inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-border bg-card p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isPurchase}
            onClick={() => setScenario("purchase")}
            className={cn(
              "rounded-full px-4 py-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:text-sm",
              isPurchase
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("demo.tabPurchase")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isPurchase}
            onClick={() => setScenario("handoff")}
            className={cn(
              "rounded-full px-4 py-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:text-sm",
              !isPurchase
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("demo.tabHandoff")}
          </button>
        </div>
      </div>

      {/* Interactive Split Command Center Mock */}
      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-border bg-card lg:grid-cols-12">
        <div className="flex flex-col justify-between border-b border-border p-5 sm:p-6 lg:col-span-7 lg:border-e lg:border-b-0">
          <div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 items-center justify-center rounded-md bg-muted text-foreground">
                  <MessageSquare className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <div className="text-sm font-medium text-foreground">
                    {t("demo.threadHeader")}
                  </div>
                  <div className="text-xs text-muted-foreground">{t("demo.channelBadge")}</div>
                </div>
              </div>

              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                  isPurchase
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-warning/40 bg-warning/10 text-warning",
                )}
              >
                {isPurchase ? (
                  <Sparkles className="size-3.5" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="size-3.5" aria-hidden="true" />
                )}
                <span>{isPurchase ? t("demo.aiBadge") : t("demo.handoffBadge")}</span>
              </span>
            </div>

            {isPurchase ? <PurchaseConversation t={t} /> : <HandoffConversation t={t} />}
          </div>
        </div>

        {/* Right Pane: Live Customer Context & COD Order Desk */}
        <div className="flex flex-col justify-between bg-background/40 p-5 sm:p-6 lg:col-span-5">
          <div>
            <div className="mb-5 flex items-center justify-between border-b border-border/70 pb-4">
              <h3 className="text-sm font-semibold text-foreground">{t("demo.deskTitle")}</h3>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground">
                {isPurchase ? (
                  <Flame className="size-3.5 text-primary" aria-hidden="true" />
                ) : (
                  <ThermometerSun className="size-3.5 text-warning" aria-hidden="true" />
                )}
                <span>{isPurchase ? t("demo.tempHot") : t("demo.tempWarm")}</span>
              </span>
            </div>

            <dl className="space-y-4 text-sm">
              <div className="rounded-lg border border-border/70 bg-card/80 p-3.5">
                <dt className="text-xs text-muted-foreground">{t("demo.customerLabel")}</dt>
                <dd className="mt-1 font-medium text-foreground">{t("demo.customerName")}</dd>
                <dd dir="ltr" className="mt-0.5 text-xs text-muted-foreground">
                  {t("demo.customerLocation")}
                </dd>
              </div>

              <div className="space-y-2.5 rounded-lg border border-border/70 bg-card/80 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-xs text-muted-foreground">{t("demo.variantLabel")}</dt>
                  <dd className="text-end text-xs font-medium text-foreground">
                    {t("demo.variantValue")}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-xs text-muted-foreground">{t("demo.deliveryLabel")}</dt>
                  <dd className="text-xs font-medium text-foreground tabular-nums">
                    {t("demo.deliveryValue")}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-border/60 pt-2.5">
                  <dt className="text-xs font-medium text-foreground">{t("demo.totalLabel")}</dt>
                  <dd className="text-lg font-semibold text-primary tabular-nums">
                    {t("demo.totalValue")}
                  </dd>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border/70 bg-card/80 px-3.5 py-3">
                <span className="text-xs text-muted-foreground">{t("demo.orderStatusLabel")}</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <CheckCircle2
                    className={cn("size-3.5", isPurchase ? "text-primary" : "text-warning")}
                    aria-hidden="true"
                  />
                  <span>
                    {isPurchase ? t("demo.orderStatusPending") : t("demo.orderStatusHandoff")}
                  </span>
                </span>
              </div>
            </dl>
          </div>

          <p className="mt-6 border-t border-border/60 pt-4 text-xs leading-relaxed text-muted-foreground">
            {t("demo.confirmHint")}
          </p>
        </div>
      </div>

      {/* Unifunl-inspired Sources -> Engine -> Outcomes strip */}
      <ArchitectureFlowStrip t={t} />
    </section>
  );
}
