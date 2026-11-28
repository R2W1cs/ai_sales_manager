"use client";

import { ArrowUp, Menu, Sparkles, X } from "lucide-react";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import Link from "next/link";
import React, { useContext, useEffect, useState } from "react";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { AuthContext } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
}

interface MobileMenuOverlayProps {
  open: boolean;
  navItems: readonly NavItem[];
  isAuthenticated: boolean;
  primaryHref: Route;
  primaryLabel: string;
  loginLabel: string;
  onClose: () => void;
}

function MobileMenuOverlay({
  open,
  navItems,
  isAuthenticated,
  primaryHref,
  primaryLabel,
  loginLabel,
  onClose,
}: MobileMenuOverlayProps): React.ReactElement {
  return (
    <div
      aria-hidden={!open}
      className={cn(
        "fixed inset-0 z-40 flex flex-col justify-between bg-background px-7 pt-24 pb-12 transition-opacity duration-300 md:hidden",
        open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <div className="flex flex-col gap-1">
        {navItems.map((item) => (
          <a
            key={item.href}
            href={item.href}
            onClick={onClose}
            className="py-2 text-4xl font-normal tracking-tight text-foreground no-underline transition-opacity hover:opacity-60"
          >
            {item.label}
          </a>
        ))}
      </div>

      <div className="flex flex-col gap-4 border-t border-border pt-6">
        {!isAuthenticated ? (
          <Link
            href={"/login" as Route}
            onClick={onClose}
            className="text-lg font-normal text-muted-foreground no-underline hover:text-foreground"
          >
            {loginLabel}
          </Link>
        ) : null}
        <Link
          href={primaryHref}
          onClick={onClose}
          className="inline-flex items-center justify-center rounded-full bg-foreground px-6 py-3.5 text-base font-medium text-background no-underline"
        >
          {primaryLabel}
        </Link>
      </div>
    </div>
  );
}

interface ScrollCtaPillProps {
  visible: boolean;
  href: Route;
  label: string;
}

function ScrollCtaPill({ visible, href, label }: ScrollCtaPillProps): React.ReactElement {
  return (
    <Link
      href={href}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      className={cn(
        "fixed inset-s-1/2 bottom-7 z-40 inline-flex -translate-x-1/2 items-center gap-2.5 rounded-full bg-foreground px-6 py-3.5 text-sm font-medium whitespace-nowrap text-background no-underline shadow-lg transition-all duration-300 rtl:translate-x-1/2",
        visible
          ? "pointer-events-auto translate-y-0 opacity-100 hover:opacity-90"
          : "pointer-events-none translate-y-20 opacity-0",
      )}
    >
      <ArrowUp className="size-4" aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}

export function MarketingHeader(): React.ReactElement {
  const t = useTranslations("marketing");
  const auth = useContext(AuthContext);
  const isAuthenticated = Boolean(auth?.isAuthenticated && auth?.user);
  const workspaceHref = (auth?.user?.platformAdmin ? "/operator" : "/inbox") as Route;

  const [scrolled, setScrolled] = useState(false);
  const [scrollPillVisible, setScrollPillVisible] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 40);
      setScrollPillVisible(y > window.innerHeight * 0.6);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navItems: readonly NavItem[] = [
    { href: "#demo", label: t("nav.demo") },
    { href: "#features", label: t("nav.features") },
    { href: "#how-it-works", label: t("nav.howItWorks") },
    { href: "#compliance", label: t("nav.compliance") },
  ];

  const primaryHref = (isAuthenticated ? workspaceHref : "/register") as Route;
  const primaryLabel = isAuthenticated ? t("nav.openInbox") : t("nav.register");

  return (
    <>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 flex h-19 items-center justify-between px-4 transition-all duration-300 sm:px-10 lg:px-14 xl:px-20",
          scrolled
            ? "border-b border-border/70 bg-background/75 backdrop-blur-xl"
            : "border-b border-transparent bg-transparent",
        )}
      >
        <Link
          href={"/" as Route}
          className="inline-flex shrink-0 items-center gap-2.5 text-foreground no-underline transition-opacity hover:opacity-85 focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={t("brand.name")}
        >
          <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Sparkles className="size-4" aria-hidden="true" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-foreground">
            {t("brand.name")}
          </span>
        </Link>

        <nav aria-label={t("brand.descriptor")} className="hidden md:block">
          <ul className="absolute inset-s-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 list-none items-center gap-8 rtl:translate-x-1/2">
            {navItems.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  className="text-[15px] font-normal whitespace-nowrap text-foreground/70 no-underline transition-colors duration-150 hover:text-foreground focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <LanguageSwitcher className="h-9 gap-1.5 rounded-full px-2.5 text-xs font-medium text-foreground/75 hover:bg-foreground/10 hover:text-foreground" />

          {!isAuthenticated ? (
            <Link
              href={"/login" as Route}
              className="hidden items-center rounded-lg px-4 py-2 text-sm font-normal text-foreground/85 no-underline transition-opacity hover:opacity-75 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:inline-flex"
            >
              {t("nav.login")}
            </Link>
          ) : null}

          <Link
            href={primaryHref}
            className="inline-flex items-center justify-center rounded-full bg-foreground px-4.5 py-2.5 text-xs font-medium whitespace-nowrap text-background no-underline transition-opacity duration-200 hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-5.5 sm:py-3 sm:text-sm"
          >
            {primaryLabel}
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? t("nav.menuClose") : t("nav.menuOpen")}
            className="inline-flex size-9 items-center justify-center rounded-full text-foreground transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="size-5" aria-hidden="true" />
            ) : (
              <Menu className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <MobileMenuOverlay
        open={mobileMenuOpen}
        navItems={navItems}
        isAuthenticated={isAuthenticated}
        primaryHref={primaryHref}
        primaryLabel={primaryLabel}
        loginLabel={t("nav.login")}
        onClose={() => setMobileMenuOpen(false)}
      />

      <ScrollCtaPill
        visible={scrollPillVisible && !mobileMenuOpen}
        href={primaryHref}
        label={isAuthenticated ? t("nav.openInbox") : t("nav.scrollCta")}
      />
    </>
  );
}
