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
import React, { useContext, useEffect, useRef } from "react";

import { AuthContext } from "@/hooks/use-auth";

export function LandingHero(): React.ReactElement {
  const t = useTranslations("marketing");
  const auth = useContext(AuthContext);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const isAuthenticated = Boolean(auth?.isAuthenticated && auth?.user);
  const workspaceHref = (auth?.user?.platformAdmin ? "/operator" : "/inbox") as Route;
  const primaryHref = (isAuthenticated ? workspaceHref : "/register") as Route;
  const primaryLabel = isAuthenticated ? t("hero.ctaPrimaryAuth") : t("hero.ctaPrimary");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      video.pause();
      return;
    }

    const handleTimeUpdate = () => {
      if (video.duration && video.currentTime >= video.duration - 0.3) {
        video.currentTime = 0;
      }
    };

    video.addEventListener("timeupdate", handleTimeUpdate);
    return () => video.removeEventListener("timeupdate", handleTimeUpdate);
  }, []);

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
      {/* Exact Pikme hero-stage & hero structure */}
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative z-20 mx-auto flex w-full max-w-[900px] flex-col items-center px-4 pt-[122px] pb-11 text-center sm:px-7 sm:pt-[136px] sm:pb-0">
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
              className="inline-flex w-full max-w-[320px] items-center justify-center rounded-full bg-foreground px-10 py-4 text-center text-[15px] font-medium tracking-[0.01em] text-background no-underline transition-opacity duration-300 hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:w-auto"
            >
              {primaryLabel}
            </Link>

            <a
              href="#demo"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-foreground/15 bg-transparent px-8 py-[15px] text-[15px] font-normal text-foreground/75 no-underline transition-colors duration-200 hover:border-foreground/30 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span>{t("hero.ctaSecondary")}</span>
              <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Exact Pikme hero-illustration-wrap with overlapping negative margin, looping video, and 4-sided fade */}
        <div className="relative mx-auto -mt-[60px] w-full max-w-[1400px] overflow-hidden px-0 sm:-mt-[40px] sm:px-10 lg:-mt-[110px] lg:px-5">
          <video
            ref={videoRef}
            width={1920}
            height={838}
            className="ms-[-7.5%] block h-auto w-[115%] max-w-none rounded-lg select-none sm:ms-0 sm:w-full"
            poster="/illustration.jpg"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
          >
            <source src="/wsvideo.mp4" type="video/mp4" />
          </video>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              background:
                "linear-gradient(to bottom, var(--background) 0%, transparent 18%, transparent 82%, var(--background) 100%), linear-gradient(to right, var(--background) 0%, transparent 12%, transparent 88%, var(--background) 100%)",
            }}
          />
        </div>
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
