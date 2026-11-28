"use client";

import {
  BarChart3,
  BellOff,
  CheckCircle2,
  ChevronDown,
  DatabaseZap,
  Globe,
  Inbox,
  Languages,
  MessageSquare,
  ShieldAlert,
} from "lucide-react";
import { useTranslations } from "next-intl";
import React, { useState } from "react";

import { cn } from "@/lib/utils";

type BrandTone = "friendly" | "pro" | "concise";

function UnifunlShowcaseGrid({
  t,
}: {
  t: ReturnType<typeof useTranslations<"marketing">>;
}): React.ReactElement {
  const [activeTone, setActiveTone] = useState<BrandTone>("friendly");

  const tones: { id: BrandTone; label: string }[] = [
    { id: "friendly", label: t("bento.toneFriendly") },
    { id: "pro", label: t("bento.tonePro") },
    { id: "concise", label: t("bento.toneConcise") },
  ];

  const dialects = [
    t("bento.dialectTn"),
    t("bento.dialectArabizi"),
    t("bento.dialectFr"),
    t("bento.dialectMsa"),
    t("bento.dialectEn"),
  ] as const;

  const stackSignals = [
    t("bento.stackSignal1"),
    t("bento.stackSignal2"),
    t("bento.stackSignal3"),
    t("bento.stackSignal4"),
  ] as const;

  const stackOutcomes = [
    t("bento.stackOutcome1"),
    t("bento.stackOutcome2"),
    t("bento.stackOutcome3"),
    t("bento.stackOutcome4"),
  ] as const;

  return (
    <div className="mb-12 grid grid-cols-1 gap-3 md:grid-cols-12">
      {/* Unifunl Card 1: Converts shoppers & escalates issues */}
      <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-6 text-start md:col-span-6">
        <div className="mb-5 space-y-3">
          <div className="rounded-lg border border-border/80 bg-background/70 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span dir="auto" className="text-xs text-muted-foreground">
                {t("bento.cardOrderBuyer")}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                <CheckCircle2 className="size-3" aria-hidden="true" />
                <span>{t("bento.cardOrderTag")}</span>
              </span>
            </div>
            <div className="text-xs font-medium text-foreground tabular-nums">
              {t("bento.cardOrderAgent")}
            </div>
          </div>

          <div className="rounded-lg border border-border/80 bg-background/70 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span dir="auto" className="text-xs text-muted-foreground">
                {t("bento.cardTicketBuyer")}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning/15 px-2.5 py-0.5 text-[11px] font-medium text-warning">
                <ShieldAlert className="size-3" aria-hidden="true" />
                <span>{t("bento.cardTicketTag")}</span>
              </span>
            </div>
            <div className="text-xs font-medium text-foreground">{t("bento.cardTicketAgent")}</div>
          </div>
        </div>

        <div>
          <h3 className="text-xl font-medium tracking-tight text-foreground">
            {t("bento.cardConvertTitle")}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {t("bento.cardConvertDesc")}
          </p>
        </div>
      </div>

      {/* Unifunl Card 2: One conversation. Everywhere. */}
      <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-6 text-start md:col-span-6">
        <div className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-lg border border-border/80 bg-background/70 p-3">
            <MessageSquare className="size-4 text-primary" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">{t("bento.channelIg")}</span>
          </div>
          <div className="flex items-center gap-2.5 rounded-lg border border-border/80 bg-background/70 p-3">
            <Inbox className="size-4 text-primary" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">{t("bento.channelMsg")}</span>
          </div>
          <div className="flex items-center gap-2.5 rounded-lg border border-border/80 bg-background/70 p-3">
            <Globe className="size-4 text-primary" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">{t("bento.channelWeb")}</span>
          </div>
          <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-border bg-background/40 p-3 opacity-75">
            <MessageSquare className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">{t("bento.channelWaSoon")}</span>
          </div>
        </div>

        <div>
          <h3 className="text-xl font-medium tracking-tight text-foreground">
            {t("bento.cardOmniTitle")}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {t("bento.cardOmniDesc")}
          </p>
        </div>
      </div>

      {/* Unifunl Card 3: Your customer's dialect. Your brand's tone. */}
      <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-6 text-start md:col-span-6">
        <div className="mb-5 space-y-4">
          <div>
            <div className="mb-2 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              {t("bento.toneTitle")}
            </div>
            <div className="inline-flex flex-wrap gap-1.5 rounded-full border border-border bg-background/70 p-1">
              {tones.map((tone) => (
                <button
                  key={tone.id}
                  type="button"
                  aria-pressed={activeTone === tone.id}
                  onClick={() => setActiveTone(tone.id)}
                  className={cn(
                    "rounded-full px-3.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    activeTone === tone.id
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tone.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {dialects.map((dialect) => (
              <span
                key={dialect}
                dir="auto"
                className="rounded-full border border-border/80 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground"
              >
                {dialect}
              </span>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-xl font-medium tracking-tight text-foreground">
            {t("bento.cardDialectTitle")}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {t("bento.cardDialectDesc")}
          </p>
        </div>
      </div>

      {/* Unifunl Card 4: Grounded in your store rules */}
      <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-6 text-start md:col-span-6">
        <div className="mb-5 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {stackSignals.map((sig) => (
              <span
                key={sig}
                className="rounded-md border border-border/80 bg-background/70 px-2.5 py-1 text-xs text-muted-foreground"
              >
                {sig}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {stackOutcomes.map((out) => (
              <span
                key={out}
                className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
              >
                {out}
              </span>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-xl font-medium tracking-tight text-foreground">
            {t("bento.cardStackTitle")}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {t("bento.cardStackDesc")}
          </p>
        </div>
      </div>
    </div>
  );
}

function FaqAccordionSection({
  t,
}: {
  t: ReturnType<typeof useTranslations<"marketing">>;
}): React.ReactElement {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const faqs = [
    { q: t("bento.faq1Q"), a: t("bento.faq1A") },
    { q: t("bento.faq2Q"), a: t("bento.faq2A") },
    { q: t("bento.faq3Q"), a: t("bento.faq3A") },
    { q: t("bento.faq4Q"), a: t("bento.faq4A") },
    { q: t("bento.faq5Q"), a: t("bento.faq5A") },
    { q: t("bento.faq6Q"), a: t("bento.faq6A") },
  ] as const;

  return (
    <section id="faq" className="mx-auto w-full max-w-[780px] px-4 py-14 sm:px-7 sm:py-20">
      <div className="mb-10 text-center">
        <span className="mb-3 inline-block text-xs font-medium tracking-widest text-muted-foreground uppercase">
          {t("bento.faqEyebrow")}
        </span>
        <h2 className="text-[clamp(26px,3vw,40px)] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
          {t("bento.faqTitle")}
        </h2>
        <p className="mx-auto mt-3 max-w-[520px] text-base text-muted-foreground">
          {t("bento.faqSubtitle")}
        </p>
      </div>

      <div className="divide-y divide-border/70 border-y border-border/70">
        {faqs.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={item.q}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="flex w-full items-center justify-between gap-6 py-5 text-start text-base font-medium text-foreground transition-colors hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:text-lg"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={cn(
                    "size-4.5 shrink-0 text-muted-foreground transition-transform duration-200",
                    isOpen ? "rotate-180 text-foreground" : "",
                  )}
                  aria-hidden="true"
                />
              </button>
              {isOpen ? (
                <p className="pb-5 text-start text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {item.a}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function BentoFeatures(): React.ReactElement {
  const t = useTranslations("marketing");

  const kpis = [
    { id: "kpi1", label: t("bento.kpi1"), value: "1 420" },
    { id: "kpi2", label: t("bento.kpi2"), value: "118" },
    { id: "kpi3", label: t("bento.kpi3"), value: "19" },
    { id: "kpi4", label: t("bento.kpi4"), value: "8.3%" },
  ] as const;

  const steps = [
    { num: t("bento.step1Num"), title: t("bento.step1Title"), desc: t("bento.step1Desc") },
    { num: t("bento.step2Num"), title: t("bento.step2Title"), desc: t("bento.step2Desc") },
    { num: t("bento.step3Num"), title: t("bento.step3Title"), desc: t("bento.step3Desc") },
  ] as const;

  return (
    <>
      <section id="features" className="mx-auto w-full max-w-[1100px] px-4 py-14 sm:px-7 sm:py-20">
        <div className="mb-12 text-center">
          <h2 className="mx-auto max-w-[760px] text-[clamp(26px,3.2vw,44px)] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
            {t("bento.title")}
          </h2>
          <p className="mx-auto mt-4 max-w-[560px] text-base leading-relaxed text-muted-foreground sm:text-lg">
            {t("bento.subtitle")}
          </p>
        </div>

        {/* Unifunl-inspired 4-card visual Bento Showcase */}
        <UnifunlShowcaseGrid t={t} />

        {/* Core 4 Strategic Pillars + 24/7 Stat Bento Grid */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-6 transition-transform duration-200 hover:scale-[1.01] md:col-span-7">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  {t("bento.pillarFluencyTag")}
                </span>
                <span className="flex size-9 items-center justify-center rounded-md bg-muted text-primary">
                  <Languages className="size-4.5" aria-hidden="true" />
                </span>
              </div>
              <h3 className="text-xl font-medium tracking-tight text-foreground sm:text-2xl">
                {t("bento.pillarFluencyTitle")}
              </h3>
              <p className="mt-2.5 max-w-[460px] text-sm leading-relaxed text-muted-foreground">
                {t("bento.pillarFluencyDesc")}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <span
                dir="auto"
                className="rounded-full border border-border bg-background/70 px-3.5 py-1.5 text-xs font-medium text-foreground"
              >
                {t("bento.chipDerja")}
              </span>
              <span
                dir="auto"
                className="rounded-full border border-border bg-background/70 px-3.5 py-1.5 text-xs font-medium text-foreground"
              >
                {t("bento.chipArabizi")}
              </span>
              <span
                dir="auto"
                className="rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs font-medium text-primary"
              >
                {t("bento.chipFrench")}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card p-6 text-center transition-transform duration-200 hover:scale-[1.01] md:col-span-5">
            <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              {t("bento.statTag")}
            </span>
            <div className="my-4 text-[clamp(48px,5vw,68px)] leading-none font-semibold tracking-[-0.04em] text-primary tabular-nums">
              {t("bento.statValue")}
            </div>
            <p className="max-w-[240px] text-sm font-medium text-foreground">
              {t("bento.statLabel")}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-6 transition-transform duration-200 hover:scale-[1.01] md:col-span-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                {t("bento.pillarStockTag")}
              </span>
              <span className="flex size-9 items-center justify-center rounded-md bg-muted text-primary">
                <DatabaseZap className="size-4.5" aria-hidden="true" />
              </span>
            </div>
            <div>
              <h3 className="text-xl font-medium tracking-tight text-foreground">
                {t("bento.pillarStockTitle")}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                {t("bento.pillarStockDesc")}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-6 transition-transform duration-200 hover:scale-[1.01] md:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                {t("bento.pillarSilenceTag")}
              </span>
              <span className="flex size-9 items-center justify-center rounded-md bg-muted text-primary">
                <BellOff className="size-4.5" aria-hidden="true" />
              </span>
            </div>
            <div>
              <h3 className="text-xl font-medium tracking-tight text-foreground sm:text-2xl">
                {t("bento.pillarSilenceTitle")}
              </h3>
              <p className="mt-2.5 max-w-[500px] text-sm leading-relaxed text-muted-foreground">
                {t("bento.pillarSilenceDesc")}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-6 transition-transform duration-200 hover:scale-[1.005] md:col-span-12">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="flex size-8 items-center justify-center rounded-md bg-muted text-primary">
                    <BarChart3 className="size-4" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                    {t("bento.pillarRoiTag")}
                  </span>
                </div>
                <h3 className="text-xl font-medium tracking-tight text-foreground sm:text-2xl">
                  {t("bento.pillarRoiTitle")}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {t("bento.pillarRoiDesc")}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-7">
                {kpis.map((kpi) => (
                  <div
                    key={kpi.id}
                    className="rounded-lg border border-border/80 bg-background/60 p-4 text-start"
                  >
                    <div className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                      {kpi.value}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{kpi.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-step How It Works row */}
      <section
        id="how-it-works"
        className="mx-auto w-full max-w-[1100px] px-4 py-12 sm:px-7 sm:py-16"
      >
        <h2 className="mb-10 text-center text-[clamp(24px,2.8vw,36px)] font-semibold tracking-[-0.03em] text-foreground">
          {t("bento.howTitle")}
        </h2>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {steps.map((step) => (
            <div
              key={step.num}
              className="flex flex-col rounded-lg border border-border bg-card p-6 text-start"
            >
              <span className="mb-4 inline-flex size-8 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background tabular-nums">
                {step.num}
              </span>
              <h3 className="text-lg font-medium tracking-tight text-foreground">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Unifunl-inspired FAQ Accordion */}
      <FaqAccordionSection t={t} />
    </>
  );
}
