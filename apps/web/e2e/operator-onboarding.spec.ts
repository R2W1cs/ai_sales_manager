import { expect, test } from "@playwright/test";

import { setMockSessionCookie } from "./helpers/auth-cookie";

test.describe("Operator Client Provisioning & Onboarding Console", () => {
  test("Operator provisions a pilot client, copies invite link, and manages pending owner invite", async ({
    page,
  }) => {
    const businessId = "11111111-1111-4111-8111-111111111111";
    const invitationId = "22222222-2222-4222-8222-222222222222";
    const reissueInvitationId = "33333333-3333-4333-8333-333333333333";

    let provisioned = false;
    let reissuedEmail = "owner@maisonjasmin.tn";

    const operatorUser = {
      id: "op-1",
      email: "founder@aisales.tn",
      name: "Founder",
      emailVerified: true,
      twoFactorEnabled: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      platformAdmin: true,
    };

    await setMockSessionCookie(page);

    await page.route("**/api/auth/get-session", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: operatorUser,
          session: {
            id: "sess-op-1",
            userId: operatorUser.id,
            expiresAt: "2099-01-01T00:00:00.000Z",
            mfaVerified: true,
            activeOrganizationId: null,
          },
        }),
      });
    });

    await page.route("**/api/v1/workspaces", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: operatorUser,
          memberships: [],
          mfaVerified: true,
          mfaSetupRequired: false,
          mfaChallengeRequired: false,
          tokenType: "Bearer",
          expiresIn: 900,
        }),
      });
    });

    await page.route("**/api/v1/platform/overview", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          generatedAt: new Date().toISOString(),
          totals: {
            businesses: provisioned ? 1 : 0,
            conversations: 0,
            messagesToday: 0,
            aiTurns30d: 0,
            aiCostUsd30d: 0,
          },
          pulse: {
            activeNow: 0,
            humanRequired: 0,
            hotLeads: 0,
            ordersPending: 0,
          },
          series: [],
          feed: [],
          businesses: provisioned
            ? [
                {
                  id: businessId,
                  name: "Maison Jasmin",
                  country: "TN",
                  industry: "fashion",
                  currency: "TND",
                  createdAt: new Date().toISOString(),
                  planCode: "starter",
                  planName: "Starter",
                  memberCount: 0,
                  ownerEmail: null,
                  pendingOwnerEmail: reissuedEmail,
                  conversationCount: 0,
                  messageCountToday: 0,
                  lastActivityAt: null,
                  channels: [],
                },
              ]
            : [],
        }),
      });
    });

    await page.route("**/api/v1/platform/businesses", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }

      const headers = route.request().headers();
      expect(headers["idempotency-key"]).toBeTruthy();

      const body = route.request().postDataJSON() as {
        name: string;
        ownerEmail: string;
        planCode: string;
      };
      expect(body.name).toBe("Maison Jasmin");
      expect(body.ownerEmail).toBe("owner@maisonjasmin.tn");
      expect(body.planCode).toBe("starter");

      provisioned = true;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          business: {
            id: businessId,
            name: "Maison Jasmin",
            industry: "fashion",
            country: "TN",
            currency: "TND",
            language: "fr",
            timezone: "Africa/Tunis",
            createdAt: new Date().toISOString(),
          },
          subscription: {
            planCode: "starter",
            planName: "Starter",
            status: "active",
            periodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
          },
          invitation: {
            id: invitationId,
            email: "owner@maisonjasmin.tn",
            role: "owner",
            expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
            createdAt: new Date().toISOString(),
            inviteUrl: `http://localhost:3000/invite?token=${invitationId}`,
          },
          inviteUrl: `http://localhost:3000/invite?token=${invitationId}`,
          emailSent: false,
        }),
      });
    });

    await page.route(`**/api/v1/platform/businesses/${businessId}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: businessId,
          name: "Maison Jasmin",
          industry: "fashion",
          country: "TN",
          currency: "TND",
          language: "fr",
          timezone: "Africa/Tunis",
          createdAt: new Date().toISOString(),
          planCode: "starter",
          planName: "Starter",
          subscriptionStatus: "active",
          counts: { products: 0, customers: 0, conversations: 0, orders: 0 },
          onboarding: {
            businessCreated: true,
            channelConnected: false,
            productsImported: false,
            aiConfigured: false,
            playgroundPassed: false,
            approvalTrialPassed: false,
            handoffAcknowledged: false,
            aiActivated: false,
          },
          members: [],
          pendingInvitations: [
            {
              id: invitationId,
              email: reissuedEmail,
              role: "owner",
              expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
              createdAt: new Date().toISOString(),
              inviteUrl: `http://localhost:3000/invite?token=${invitationId}`,
            },
          ],
          channels: [],
          recentConversations: [],
        }),
      });
    });

    await page.route(
      `**/api/v1/platform/businesses/${businessId}/owner-invitation`,
      async (route) => {
        const headers = route.request().headers();
        expect(headers["idempotency-key"]).toBeTruthy();

        const body = route.request().postDataJSON() as { ownerEmail: string };
        reissuedEmail = body.ownerEmail;

        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            invitation: {
              id: reissueInvitationId,
              email: reissuedEmail,
              role: "owner",
              expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
              createdAt: new Date().toISOString(),
              inviteUrl: `http://localhost:3000/invite?token=${reissueInvitationId}`,
            },
            inviteUrl: `http://localhost:3000/invite?token=${reissueInvitationId}`,
            emailSent: true,
          }),
        });
      },
    );

    await page.goto("/operator");
    await expect(page.getByTestId("operator-home")).toBeVisible();

    await page.getByTestId("open-provision-dialog-button").click();
    await expect(page.getByTestId("provision-client-dialog")).toBeVisible();

    await page.getByTestId("provision-store-name-input").fill("Maison Jasmin");
    await page.getByTestId("provision-owner-email-input").fill("owner@maisonjasmin.tn");
    await page.getByTestId("provision-submit-button").click();

    await expect(page.getByTestId("provision-success-panel")).toBeVisible();
    await expect(page.getByTestId("provision-invite-url")).toHaveValue(
      `http://localhost:3000/invite?token=${invitationId}`,
    );

    // Close modal and verify the newly provisioned store shows the pending-invite badge on /operator
    await page
      .getByTestId("provision-success-panel")
      .getByRole("button", { name: "Fermer" })
      .click();
    await expect(page.getByText("Maison Jasmin")).toBeVisible();
    await expect(page.getByText("Invitation en attente")).toBeVisible();
    await expect(page.getByText("TN · owner@maisonjasmin.tn")).toBeVisible();

    await page.getByRole("button", { name: /Maison Jasmin/ }).click();
    await expect(page).toHaveURL(`/operator/businesses/${businessId}`);
    await expect(page.getByText("Maison Jasmin")).toBeVisible();
    await expect(page.getByTestId("reissue-owner-invite-form")).toBeVisible();

    await page.getByTestId("reissue-owner-email-input").fill("corrected@maisonjasmin.tn");
    await page.getByTestId("reissue-owner-submit-button").click();
    await expect(page.getByText("corrected@maisonjasmin.tn").first()).toBeVisible();
  });

  test("Owner accepting invite activates workspace and routes to /2fa/setup?redirect=%2Fonboarding", async ({
    page,
  }) => {
    const businessId = "44444444-4444-4444-8444-444444444444";
    const invitationId = "55555555-5555-4555-8555-555555555555";
    let accepted = false;

    const ownerUser = {
      id: "owner-new-1",
      email: "owner@maisonjasmin.tn",
      name: "Jasmin Owner",
      emailVerified: true,
      twoFactorEnabled: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      platformAdmin: false,
    };

    await setMockSessionCookie(page);

    await page.route("**/api/auth/get-session", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: ownerUser,
          session: {
            id: "sess-owner-new-1",
            userId: ownerUser.id,
            expiresAt: "2099-01-01T00:00:00.000Z",
            mfaVerified: false,
            activeOrganizationId: accepted ? businessId : null,
          },
        }),
      });
    });

    await page.route("**/api/v1/workspaces", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: ownerUser,
          memberships: accepted
            ? [
                {
                  businessId,
                  businessName: "Maison Jasmin",
                  role: "owner",
                  joinedAt: "2026-01-01T00:00:00.000Z",
                },
              ]
            : [],
          mfaVerified: false,
          mfaSetupRequired: accepted,
          mfaChallengeRequired: false,
          tokenType: "Bearer",
          expiresIn: 900,
        }),
      });
    });

    await page.route(`**/api/v1/invitations/${invitationId}/accept`, async (route) => {
      accepted = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ businessId, role: "owner" }),
      });
    });

    await page.goto(`/invite?token=${invitationId}`);
    await expect(page.getByText("owner@maisonjasmin.tn")).toBeVisible();

    await page.getByRole("button", { name: "Accepter l'invitation" }).click();
    await expect(page).toHaveURL(`/2fa/setup?redirect=${encodeURIComponent("/onboarding")}`);
    const activeBiz = await page.evaluate(() => window.localStorage.getItem("active_business_id"));
    expect(activeBiz).toBe(businessId);
  });
});
