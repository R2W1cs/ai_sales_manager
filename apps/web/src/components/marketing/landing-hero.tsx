"use client";

import {
  ArrowRight,
  Banknote,
  Languages,
  MessageSquare,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import Link from "next/link";
import React, { useContext } from "react";

import { HeroProductPreview } from "@/components/marketing/hero-product-preview";
import { AuthContext } from "@/hooks/use-auth";

export function LandingHero(): React.ReactElement {
  const t = useTranslations("marketing");
  const auth = useContext(AuthContext);

  const isAuthenticated = Boolean(auth?.isAuthenticated && auth?.user);
  const workspaceHref = (auth?.user?.platformAdmin ? "/operator" : "/inbox") as Route;
  // Pilot is invite-only: unauthenticated CTAs go to login, not public registration.
  const primaryHref = (isAuthenticated ? workspaceHref : "/login") as Route;
  const primaryLabel = isAuthenticated ? t("hero.ctaPrimaryAuth") : t("hero.ctaLogin");

  const trustBadges = [
    { icon: ShieldCheck, label: t("hero.badgeMeta") },
    { icon: PackageCheck, label: t("hero.badgeStock") },
    { icon: Banknote, label: t("hero.badgeCod") },
  ] as const;

  const capabilityItems = [
    { icon: MessageSquare, label: t("hero.marqueeIg") },
    { icon: MessageSquare, label: t("hero.marqueeMsg") },
    { icon: Languages, label: t("hero.marqueeDerja") },
    { icon: Languages, label: t("hero.marqueeFrench") },
    { icon: ShieldCheck, label: t("hero.marqueeInpdp") },
  ] as const;

  return (
    <section className="relative z-0 overflow-hidden bg-background">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[70%] bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--primary)_14%,transparent),transparent_62%)]"
      />
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative z-20 mx-auto flex w-full max-w-[900px] flex-col items-center px-4 pt-[122px] pb-10 text-center sm:px-7 sm:pt-[136px] sm:pb-12">
          <h1 className="mb-6 text-[clamp(30px,4.2vw,58px)] leading-[1.1] font-medium tracking-[-0.03em] text-foreground">
            {t("hero.headlinePrimary")}
            <br />
            {t("hero.headlineConnector")}
            <span className="font-light text-foreground/70">{t("hero.headlineAccent")}</span>
          </h1>

          <p className="mb-8 max-w-[580px] text-base leading-[1.5] font-normal text-foreground/55 sm:text-[18px]">
            {t("hero.subheadline")}
          </p>

          <div className="flex w-full flex-col items-center justify-center gap-2.5 sm:w-auto sm:flex-row sm:gap-3">
            <Link
              href={primaryHref}
              className="inline-flex w-full max-w-[320px] items-center justify-center rounded-full bg-primary px-10 py-4 text-center text-[15px] font-medium tracking-[0.01em] text-primary-foreground no-underline transition-opacity duration-300 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:w-auto"
            >
              {primaryLabel}
            </Link>

            <a
              href="#demo"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-primary/25 bg-card/80 px-8 py-[15px] text-[15px] font-normal text-foreground/80 no-underline transition-colors duration-200 hover:border-primary/45 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span>{t("hero.ctaSecondary")}</span>
              <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
            </a>
          </div>
        </div>

        <HeroProductPreview />
      </div>

      {/* Trust pills & channel capabilities strip below the hero video */}
      <div className="relative mx-auto w-full max-w-[1160px] px-4 pt-2 pb-14 sm:pt-4 sm:pb-18">
        <div className="mb-6 flex flex-wrap items-center justify-center gap-2">
          {trustBadges.map((badge) => {
            const Icon = badge.icon;
            return (
              <span
                key={badge.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-3.5 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur-sm"
              >
                <Icon className="size-3.5 text-primary" aria-hidden="true" />
                <span>{badge.label}</span>
              </span>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 sm:gap-x-12">
          {capabilityItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex items-center gap-2 text-foreground/55 transition-colors duration-200 hover:text-foreground/90"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="text-sm font-normal tracking-tight whitespace-nowrap sm:text-base">
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
