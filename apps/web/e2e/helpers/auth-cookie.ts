import type { Page } from "@playwright/test";

export async function setMockSessionCookie(page: Page): Promise<void> {
  await page.context().addCookies([
    {
      name: "better-auth.session_token",
      value: "e2e-mock-session",
      url: "http://localhost:3000",
    },
  ]);
}
