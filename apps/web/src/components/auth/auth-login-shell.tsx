"use client";

import { Banknote, MessageSquare, PackageCheck, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import React from "react";

import { LanguageSwitcher } from "@/components/layout/language-switcher";

export function AuthLoginShell({ children }: { children: React.ReactNode }) {
  const tAuth = useTranslations("auth");
  const tMarketing = useTranslations("marketing");

  const highlights = [
    { icon: MessageSquare, label: tAuth("loginHighlightInbox") },
    { icon: PackageCheck, label: tAuth("loginHighlightStock") },
    { icon: Banknote, label: tAuth("loginHighlightCod") },
    { icon: ShieldCheck, label: tAuth("loginHighlightMeta") },
  ] as const;

  return (
    <div className="relative min-h-svh overflow-hidden bg-background">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_80%_60%_at_0%_0%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_55%),radial-gradient(ellipse_70%_50%_at_100%_100%,color-mix(in_oklch,var(--success)_12%,transparent),transparent_50%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 [background-image:radial-gradient(color-mix(in_oklch,var(--foreground)_8%,transparent)_1px,transparent_1px)] [background-size:22px_22px] opacity-[0.35]"
      />

      <div className="mx-auto grid min-h-svh w-full max-w-[1200px] lg:grid-cols-[1.05fr_0.95fr]">
        <aside className="relative hidden flex-col justify-between border-e border-border/70 bg-card/40 p-8 backdrop-blur-sm lg:flex lg:p-12 xl:p-14">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-foreground no-underline transition-opacity hover:opacity-80"
            >
              <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground shadow-xs">
                AI
              </span>
              <span className="text-sm font-semibold tracking-tight">AI Sales Agent</span>
            </Link>

            <div className="mt-14 max-w-md">
              <p className="mb-3 text-xs font-semibold tracking-[0.14em] text-primary uppercase">
                {tAuth("loginPanelEyebrow")}
              </p>
              <h1 className="text-[clamp(1.75rem,2.6vw,2.35rem)] leading-[1.15] font-semibold tracking-tight text-foreground">
                {tAuth("loginPanelTitle")}
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                {tAuth("loginPanelDescription")}
              </p>
            </div>

            <ul className="mt-10 space-y-3">
              {highlights.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.label}
                    className="flex items-start gap-3 rounded-lg border border-border/80 bg-background/70 px-3.5 py-3"
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="text-sm leading-snug text-foreground/85">{item.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            {tMarketing("footer.metaReviewNote")}
          </p>
        </aside>

        <section className="relative flex flex-col px-4 py-5 sm:px-8 sm:py-8">
          <header className="mb-6 flex items-center justify-between lg:mb-0 lg:justify-end">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-foreground no-underline lg:hidden"
            >
              <span className="flex size-8 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
                AI
              </span>
              <span className="text-sm font-semibold tracking-tight">AI Sales Agent</span>
            </Link>
            <LanguageSwitcher />
          </header>

          <div className="flex flex-1 items-center justify-center py-4 sm:py-8">
            <div className="w-full max-w-[440px]">{children}</div>
          </div>
        </section>
      </div>
    </div>
  );
}
