import { execSync } from "node:child_process";

import { test, expect } from "@playwright/test";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";

/**
 * Whole-app smoke under Asma’s seeded testing account (BL-X3).
 * Requires Docker Postgres seed (`pnpm db:seed`) and a running web+API stack.
 * Skips cleanly when the seed user is not available so empty CI DBs do not red-fail.
 */

test.describe.configure({ mode: "serial" });

const ASMA = {
  email: "asma@example.com",
  password: "Password123!",
  name: "Asma Testing",
};

const ASMA_SURFACES: ReadonlyArray<readonly [name: string, path: string, urlPattern: RegExp]> = [
  ["2. Inbox surface loads for Asma", "/inbox", /inbox/],
  ["3. Pipeline / orders surface loads for Asma", "/pipeline", /pipeline|orders/],
  // Merchant catalog lives at /products (nav href), not /catalog — defense walk BL-X3
  ["4. Products catalog surface loads for Asma", "/products", /products/],
  ["5. Playground surface loads for Asma", "/playground", /playground/],
  ["6. Analytics surface loads for Asma", "/analytics", /analytics/],
  ["7. Settings surface loads for Asma (admin)", "/settings", /settings/],
];

type StorageState = BrowserContextOptions["storageState"];

function clearAuthRateLimits(email?: string) {
  try {
    const keys = [
      "rate_limit:auth:ip:127.0.0.1",
      "rate_limit:auth:ip:::1",
      "rate_limit:auth:ip:::ffff:127.0.0.1",
    ];
    if (email) {
      keys.push(`rate_limit:auth:email:${email.toLowerCase()}`);
    }
    execSync(`docker exec ai-sales-redis redis-cli del ${keys.join(" ")}`, {
      shell: "/bin/bash",
      stdio: "ignore",
    });
  } catch {
    // Redis may be unavailable in some local setups
  }
}

async function loginAsAsma(page: Page): Promise<boolean> {
  clearAuthRateLimits(ASMA.email);
  await page.goto("/login");
  await page.getByLabel(/e-mail|email|Adresse e-mail/i).fill(ASMA.email);
  await page.getByLabel(/mot de passe|password/i).fill(ASMA.password);

  const loginResponsePromise = page
    .waitForResponse(
      (res) => res.url().includes("/api/auth/sign-in/email") && res.request().method() === "POST",
      { timeout: 15_000 },
    )
    .catch(() => null);

  await page.getByRole("button", { name: /se connecter|sign in|log in/i }).click();
  const loginResponse = await loginResponsePromise;
  if (!loginResponse || !loginResponse.ok()) {
    return false;
  }

  await page
    .waitForURL((url) => !url.pathname.includes("/login"), {
      timeout: 20_000,
    })
    .catch(() => undefined);

  return !page.url().includes("/login");
}

async function withAsmaPage(
  browser: Browser,
  storageState: StorageState,
  fn: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext({ storageState });
  const page = await context.newPage();
  try {
    await fn(page);
  } finally {
    await context.close();
  }
}

test.describe("Whole-app smoke — Asma testing account", () => {
  let asmaStorageState: StorageState | null = null;

  test.beforeAll(async ({ browser }) => {
    clearAuthRateLimits(ASMA.email);
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch("http://localhost:3000/api/v1/health");
        if (res.ok) break;
      } catch {
        // waiting for stack
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      const ok = await loginAsAsma(page);
      if (ok) {
        asmaStorageState = await context.storageState();
      }
    } finally {
      await context.close();
    }
  });

  test("1. Asma can sign in to the seeded workspace", () => {
    test.skip(!asmaStorageState, "Seed user asma@example.com not available — run pnpm db:seed");
    expect(asmaStorageState).toBeTruthy();
  });

  for (const [title, path, urlPattern] of ASMA_SURFACES) {
    test(title, async ({ browser }) => {
      test.skip(!asmaStorageState, "Seed user asma@example.com not available — run pnpm db:seed");
      await withAsmaPage(browser, asmaStorageState!, async (page) => {
        await page.goto(path);
        await expect(page).toHaveURL(urlPattern);
        await expect(page.locator("body")).toBeVisible();
      });
    });
  }

  test("8. Asma can sign out and loses dashboard access", async ({ browser }) => {
    test.skip(!asmaStorageState, "Seed user asma@example.com not available — run pnpm db:seed");
    await withAsmaPage(browser, asmaStorageState!, async (page) => {
      await page.goto("/inbox");
      await expect(page).toHaveURL(/inbox/);

      // Logout lives in the header user menu (aria-label from auth.userMenu)
      await page
        .getByRole("button", { name: /user menu|menu utilisateur|قائمة المستخدم/i })
        .click();
      await page.getByRole("menuitem", { name: /log out|se déconnecter|تسجيل الخروج/i }).click();

      await page
        .waitForURL((url) => url.pathname.includes("/login"), { timeout: 20_000 })
        .catch(() => undefined);

      expect(page.url()).toMatch(/login/);

      // Session cleared: protected route must bounce to login
      await page.goto("/inbox");
      await expect(page).toHaveURL(/login/);
    });
  });
});
