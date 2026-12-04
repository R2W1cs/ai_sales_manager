/**
 * Automated TDD Test Suite for T-WEB-11 — Public Marketing Landing Page UI (`/`)
 * Generated from backlog card acceptance criteria.
 */

/// <reference types="jest" />
import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { renderToString } from "react-dom/server";

import { AuthContext, type AuthContextValue } from "@/hooks/use-auth";
import arMessages from "@/i18n/messages/ar.json";
import enMessages from "@/i18n/messages/en.json";
import frMessages from "@/i18n/messages/fr.json";

import Home from "./page";

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    refresh: jest.fn(),
    prefetch: jest.fn(),
  }),
  usePathname: () => "/",
}));

function makeAuthValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: null,
    memberships: [],
    mfaVerified: false,
    mfaSetupRequired: false,
    mfaChallengeRequired: false,
    isAuthenticated: false,
    isLoading: false,
    login: jest.fn(),
    acceptInvite: jest.fn(),
    logout: jest.fn(),
    refreshSession: jest.fn(),
    setSession: jest.fn(),
    ...overrides,
  };
}

describe("Public Marketing Landing Page UI (`/`) (T-WEB-11)", () => {
  it("Landing Page: Renders hero, chat demo, bento grid, and working auth CTA links in French.", () => {
    const html = renderToString(
      <NextIntlClientProvider locale="fr" messages={frMessages}>
        <Home />
      </NextIntlClientProvider>,
    );

    // Hero proposition, product inbox preview, & trust badges
    expect(html).toContain(frMessages.marketing.hero.headlinePrimary);
    expect(html).toContain(frMessages.marketing.hero.headlineAccent);
    expect(html).toContain(frMessages.marketing.hero.previewWindowLabel);
    expect(html).toContain(frMessages.marketing.hero.previewOrderLabel);
    expect(html).not.toContain('src="/wsvideo.mp4"');
    expect(html).not.toContain('poster="/illustration.jpg"');
    expect(html).toContain(frMessages.marketing.hero.badgeMeta);
    expect(html).toContain(frMessages.marketing.hero.badgeStock);
    expect(html).toContain(frMessages.marketing.hero.badgeCod);

    // Interactive Derja/French chat simulation & COD order desk in DT
    expect(html).toContain(frMessages.marketing.demo.buyerMsg1);
    expect(html).toContain(frMessages.marketing.demo.totalValue);
    expect(html).toContain("136 DT");

    // 4-pillar Bento Grid & Unifunl-inspired sections (flow strip, dialect/tone, FAQ)
    expect(html).toContain(frMessages.marketing.bento.pillarFluencyTitle);
    expect(html).toContain(frMessages.marketing.bento.pillarStockTitle);
    expect(html).toContain(frMessages.marketing.bento.pillarSilenceTitle);
    expect(html).toContain(frMessages.marketing.bento.pillarRoiTitle);
    expect(html).toContain(frMessages.marketing.bento.cardOmniTitle);
    expect(html).toContain(frMessages.marketing.bento.cardDialectTitle);
    expect(html).toContain(frMessages.marketing.bento.faqTitle);
    expect(html).toContain(frMessages.marketing.demo.flowEngineLabel);

    // Working Auth & Meta Compliance links
    expect(html).toContain('href="/register"');
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/data-deletion"');
  });

  it("renders full localized marketing content in Arabic (RTL) and English.", () => {
    const arHtml = renderToString(
      <NextIntlClientProvider locale="ar" messages={arMessages}>
        <Home />
      </NextIntlClientProvider>,
    );
    expect(arHtml).toContain(arMessages.marketing.hero.headlinePrimary);
    expect(arHtml).toContain(arMessages.marketing.bento.pillarSilenceTitle);

    const enHtml = renderToString(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <Home />
      </NextIntlClientProvider>,
    );
    expect(enHtml).toContain(enMessages.marketing.hero.headlinePrimary);
    expect(enHtml).toContain(enMessages.marketing.bento.pillarSilenceTitle);
  });

  it("links directly to /inbox when an authenticated merchant session is active.", () => {
    const authValue = makeAuthValue({
      isAuthenticated: true,
      user: {
        id: "user-1",
        email: "merchant@boutique.tn",
        name: "Amira",
        emailVerified: true,
        platformAdmin: false,
        createdAt: "2026-09-01T00:00:00.000Z",
      },
    });

    const html = renderToString(
      <NextIntlClientProvider locale="fr" messages={frMessages}>
        <AuthContext.Provider value={authValue}>
          <Home />
        </AuthContext.Provider>
      </NextIntlClientProvider>,
    );

    expect(html).toContain('href="/inbox"');
    expect(html).toContain(frMessages.marketing.hero.ctaPrimaryAuth);
  });

  it("links to /operator when an authenticated platform admin session is active.", () => {
    const authValue = makeAuthValue({
      isAuthenticated: true,
      user: {
        id: "admin-1",
        email: "ops@aisalesagent.tn",
        name: "Ops Admin",
        emailVerified: true,
        platformAdmin: true,
        createdAt: "2026-09-01T00:00:00.000Z",
      },
    });

    const html = renderToString(
      <NextIntlClientProvider locale="fr" messages={frMessages}>
        <AuthContext.Provider value={authValue}>
          <Home />
        </AuthContext.Provider>
      </NextIntlClientProvider>,
    );

    expect(html).toContain('href="/operator"');
  });
});
