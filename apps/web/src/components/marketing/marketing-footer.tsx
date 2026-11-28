"use client";

import { Sparkles } from "lucide-react";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import Link from "next/link";
import React, { useContext } from "react";

import { AuthContext } from "@/hooks/use-auth";

export function MarketingFooter(): React.ReactElement {
  const t = useTranslations("marketing");
  const tCommon = useTranslations("common");
  const auth = useContext(AuthContext);
  const isAuthenticated = Boolean(auth?.isAuthenticated && auth?.user);
  const workspaceHref = (auth?.user?.platformAdmin ? "/operator" : "/inbox") as Route;

  return (
    <footer
      id="compliance"
      className="border-t border-border bg-background px-4 pt-16 pb-12 sm:px-10 lg:px-14 xl:px-20"
    >
      <div className="mx-auto max-w-[1280px]">
        <div className="grid grid-cols-1 gap-10 pb-14 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand Column */}
          <div className="flex flex-col items-start lg:col-span-5">
            <Link
              href={"/" as Route}
              className="mb-4 inline-flex items-center gap-2.5 text-foreground no-underline"
            >
              <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Sparkles className="size-4" aria-hidden="true" />
              </span>
              <span className="text-base font-semibold tracking-tight">{t("brand.name")}</span>
            </Link>

            <p className="mb-5 max-w-[300px] text-sm leading-relaxed text-muted-foreground">
              {t("brand.tagline")}
            </p>

            <Link
              href={(isAuthenticated ? workspaceHref : "/register") as Route}
              className="text-sm font-medium text-foreground/85 no-underline transition-colors hover:text-foreground"
            >
              {isAuthenticated ? t("nav.openInbox") : t("footer.cta")}
            </Link>
          </div>

          {/* Product Column */}
          <div className="lg:col-span-2">
            <div className="mb-4 text-xs font-medium tracking-wider text-muted-foreground uppercase">
              {t("footer.colProduct")}
            </div>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a
                  href="#demo"
                  className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                >
                  {t("footer.linkDemo")}
                </a>
              </li>
              <li>
                <a
                  href="#features"
                  className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                >
                  {t("footer.linkFeatures")}
                </a>
              </li>
              <li>
                <a
                  href="#how-it-works"
                  className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                >
                  {t("footer.linkHowItWorks")}
                </a>
              </li>
              {isAuthenticated ? (
                <li>
                  <Link
                    href={workspaceHref}
                    className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                  >
                    {t("footer.linkInbox")}
                  </Link>
                </li>
              ) : (
                <>
                  <li>
                    <Link
                      href={"/login" as Route}
                      className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                    >
                      {t("footer.linkLogin")}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={"/register" as Route}
                      className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                    >
                      {t("footer.linkRegister")}
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Legal & Compliance Column (Meta App Review required) */}
          <div className="lg:col-span-2">
            <div className="mb-4 text-xs font-medium tracking-wider text-muted-foreground uppercase">
              {t("footer.colLegal")}
            </div>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link
                  href={"/privacy" as Route}
                  className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                >
                  {t("footer.linkPrivacy")}
                </Link>
              </li>
              <li>
                <Link
                  href={"/terms" as Route}
                  className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                >
                  {t("footer.linkTerms")}
                </Link>
              </li>
              <li>
                <Link
                  href={"/data-deletion" as Route}
                  className="text-muted-foreground no-underline transition-colors hover:text-foreground"
                >
                  {t("footer.linkDataDeletion")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Developer Contact & Meta Review Column */}
          <div className="lg:col-span-3">
            <div className="mb-4 text-xs font-medium tracking-wider text-muted-foreground uppercase">
              {t("footer.colContact")}
            </div>
            <div className="space-y-3 text-sm text-muted-foreground">
              <div>
                <div className="text-xs text-muted-foreground/80">
                  {t("footer.supportEmailLabel")}
                </div>
                <a
                  href={`mailto:${t("footer.supportEmail")}`}
                  className="font-medium text-foreground no-underline transition-opacity hover:opacity-80"
                >
                  {t("footer.supportEmail")}
                </a>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t("footer.metaReviewNote")}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 border-t border-border/70 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <span>{t("footer.copyright")}</span>
          <span>{tCommon("localSupport")}</span>
        </div>
      </div>
    </footer>
  );
}
