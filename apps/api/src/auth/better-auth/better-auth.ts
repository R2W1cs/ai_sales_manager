import { createHmac, timingSafeEqual } from "node:crypto";

import * as argon2 from "argon2";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { organization } from "better-auth/plugins/organization";
import { twoFactor } from "better-auth/plugins/two-factor";

import { env } from "@app/shared/server";

import { shouldTrustProxy } from "../../bootstrap";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { emailService } from "../email/email.service";
import { ac, adminRole, employeeRole, ownerRole } from "./better-auth-permissions";
import { publishAuthRevocation } from "./revocation-events";

const secret = env.BETTER_AUTH_SECRET;
const baseURL = env.BETTER_AUTH_URL;
const frontendURL = (env.PUBLIC_APP_URL || env.CORS_ORIGIN || "http://localhost:3000").replace(
  /\/$/,
  "",
);

function buildTrustedOrigins(): string[] {
  const origins = new Set<string>();
  for (const candidate of [frontendURL, env.CORS_ORIGIN, env.PUBLIC_APP_URL, baseURL]) {
    if (typeof candidate === "string" && candidate.length > 0) {
      origins.add(candidate.replace(/\/$/, ""));
    }
  }
  if (env.NODE_ENV !== "production") {
    origins.add("http://localhost:3000");
    origins.add("http://localhost:3001");
    origins.add("http://127.0.0.1:3000");
    origins.add("http://localhost:4000");
  }
  return [...origins];
}

function parseTrustedProxies(): string[] | undefined {
  if (!shouldTrustProxy() || typeof env.TRUSTED_PROXIES !== "string") {
    return undefined;
  }
  const entries = env.TRUSTED_PROXIES.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return entries.length > 0 ? entries : undefined;
}

interface VerificationJwtPayload {
  email: string;
  userId?: string;
  updateTo?: string;
}

function parseJsonObject(segment: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function verifyVerificationJwtPayload(
  token: string,
  signingSecret: string,
): VerificationJwtPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null;
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = parseJsonObject(headerB64);
  if (!header || header.alg !== "HS256") {
    return null;
  }

  const expectedSig = createHmac("sha256", signingSecret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const actualSig = Buffer.from(sigB64, "base64url");
  if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
    return null;
  }

  const payload = parseJsonObject(payloadB64);
  if (
    !payload ||
    typeof payload.email !== "string" ||
    typeof payload.exp !== "number" ||
    payload.exp * 1000 <= Date.now()
  ) {
    return null;
  }

  return {
    email: payload.email,
    userId: typeof payload.userId === "string" ? payload.userId : undefined,
    updateTo: typeof payload.updateTo === "string" ? payload.updateTo : undefined,
  };
}

function extractVerifyEmailToken(ctx: { query?: unknown; request?: Request }): string {
  const queryToken =
    ctx.query && typeof ctx.query === "object"
      ? (ctx.query as Record<string, unknown>).token
      : undefined;
  if (typeof queryToken === "string" && queryToken.trim().length > 0) {
    return queryToken.trim();
  }
  if (ctx.request?.url) {
    try {
      return new URL(ctx.request.url).searchParams.get("token")?.trim() ?? "";
    } catch {
      return "";
    }
  }
  return "";
}

const useSecureCookies =
  env.COOKIE_SECURE === "true" || (env.COOKIE_SECURE !== "false" && env.NODE_ENV === "production");

async function revokeUnverifiedUserSessions(
  userId: string,
  excludeSessionId?: string,
): Promise<void> {
  const stale = await prisma.session.findMany({
    where: {
      userId,
      ...(excludeSessionId ? { id: { not: excludeSessionId } } : {}),
      mfaVerified: false,
    },
    select: { id: true },
  });
  if (stale.length === 0) {
    return;
  }

  await prisma.session.deleteMany({
    where: { id: { in: stale.map((s) => s.id) } },
  });
  for (const s of stale) {
    await publishAuthRevocation({
      type: "session_revoked",
      userId,
      sessionId: s.id,
    });
  }
}

function dispatchEmailTask(task: () => Promise<void>): Promise<void> | void {
  if (env.NODE_ENV === "test") {
    return task();
  }
  void task().catch((err) => {
    logger.error({ err }, "Auth background email task failed");
  });
}

async function dispatchLoggedAuthEmail(params: {
  userId: string;
  kind: string;
  send: () => Promise<boolean>;
}): Promise<void> {
  await dispatchEmailTask(async () => {
    try {
      const sent = await params.send();
      if (!sent) {
        logger.warn(
          { userId: params.userId, kind: params.kind },
          "Auth email not delivered (mail service unavailable or unconfigured)",
        );
      }
    } catch (err) {
      logger.error({ err, userId: params.userId, kind: params.kind }, "Auth email delivery failed");
    }
  });
}

interface AuthAfterContext {
  path: string;
  body?: unknown;
  context: {
    returned?: unknown;
    newSession?: { user?: { id?: string } } | null;
    session?: {
      user?: { id?: string; twoFactorEnabled?: boolean | null };
      session?: { id?: string };
    } | null;
  };
}

async function handleSignInAfter(ctx: AuthAfterContext): Promise<void> {
  const returned = ctx.context.returned as { twoFactorRedirect?: boolean } | undefined;
  const bodyEmail = (ctx.body as { email?: unknown } | undefined)?.email;
  const normalizedEmail = typeof bodyEmail === "string" ? bodyEmail.toLowerCase().trim() : "";

  const signedInUserId =
    ctx.context.newSession?.user?.id ??
    (returned?.twoFactorRedirect && normalizedEmail
      ? (
          await prisma.user
            .findUnique({ where: { email: normalizedEmail }, select: { id: true } })
            .catch(() => null)
        )?.id
      : undefined);

  if (!signedInUserId) {
    return;
  }

  logger.info(
    {
      event: "auth.signin",
      userId: signedInUserId,
      twoFactorRedirect: Boolean(returned?.twoFactorRedirect),
    },
    "User sign-in succeeded",
  );

  // Lazy-upgrade legacy $argon2 password hashes to Better Auth canonical scrypt on valid sign-in.
  const rawPassword = (ctx.body as { password?: unknown } | undefined)?.password;
  if (typeof rawPassword !== "string" || rawPassword.length === 0) {
    return;
  }

  try {
    const acct = await prisma.account.findFirst({
      where: { userId: signedInUserId, providerId: "credential" },
      select: { id: true, password: true },
    });
    if (acct?.password?.startsWith("$argon2")) {
      const rehashed = await hashPassword(rawPassword);
      await prisma.account.update({
        where: { id: acct.id },
        data: { password: rehashed },
      });
    }
  } catch {
    // Non-fatal: keep existing working credential hash if lazy upgrade fails
  }
}

async function handleSessionRevocationAfter(ctx: AuthAfterContext): Promise<void> {
  const userId = ctx.context.session?.user?.id;
  const sessionId = ctx.context.session?.session?.id;

  if (ctx.path === "/change-password" && userId) {
    const body = ctx.body as { revokeOtherSessions?: boolean } | undefined;
    logger.info(
      {
        event: "auth.password_changed",
        userId,
        revokeOtherSessions: Boolean(body?.revokeOtherSessions),
      },
      "User password changed",
    );
    if (body?.revokeOtherSessions) {
      await publishAuthRevocation({
        type: "session_revoked",
        userId,
        excludeSessionId: sessionId,
      });
    }
    return;
  }

  if (ctx.path === "/revoke-sessions" && userId) {
    await publishAuthRevocation({ type: "session_revoked", userId });
    return;
  }

  if (ctx.path === "/revoke-other-sessions" && userId && sessionId) {
    await publishAuthRevocation({
      type: "session_revoked",
      userId,
      excludeSessionId: sessionId,
    });
    return;
  }

  if (ctx.path === "/sign-out" && userId && sessionId) {
    await publishAuthRevocation({
      type: "session_revoked",
      userId,
      sessionId,
    });
  }
}

async function handleMfaEnrollmentAfter(ctx: AuthAfterContext): Promise<void> {
  if (ctx.path !== "/two-factor/verify-totp" || ctx.context.newSession) {
    return;
  }
  const activeSession = ctx.context.session;
  const userId = activeSession?.user?.id;
  const sessionId = activeSession?.session?.id;
  if (userId && sessionId && activeSession.user?.twoFactorEnabled) {
    logger.info(
      { event: "auth.mfa_enrolled", userId, sessionId },
      "User completed TOTP MFA enrollment",
    );
    await revokeUnverifiedUserSessions(userId, sessionId);
  }
}

const VERIFY_EMAIL_INTENT_MAX_TTL_MS = 24 * 60 * 60 * 1000;

export function signVerifyEmailIntent(
  email: string,
  ttlMs = 30 * 60 * 1000,
): { exp: string; sig: string } {
  const normalized = email.toLowerCase().trim();
  const exp = String(Date.now() + ttlMs);
  const sig = createHmac("sha256", secret)
    .update(`verify-email-intent:${normalized}:${exp}`)
    .digest("base64url");
  return { exp, sig };
}

export function verifyVerifyEmailIntent(email: string, exp: string, sig: string): boolean {
  const normalized = email.toLowerCase().trim();
  if (!normalized || !exp || !sig) {
    return false;
  }
  const expMs = Number(exp);
  const now = Date.now();
  if (!Number.isFinite(expMs) || expMs < now || expMs - now > VERIFY_EMAIL_INTENT_MAX_TTL_MS) {
    return false;
  }
  const expected = createHmac("sha256", secret)
    .update(`verify-email-intent:${normalized}:${exp}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
}

const MFA_VERIFY_PATHS = new Set(["/two-factor/verify-totp", "/two-factor/verify-backup-code"]);

export const auth = betterAuth({
  appName: "AI Sales Manager",
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  secret,
  baseURL,
  trustedOrigins: buildTrustedOrigins(),
  disabledPaths: [
    // Workspace & membership mutations route exclusively through MembersService
    // so PostgreSQL advisory locks hold across quota/sole-owner checks and writes.
    "/organization/create",
    "/organization/update",
    "/organization/delete",
    "/organization/invite-member",
    "/organization/accept-invitation",
    "/organization/reject-invitation",
    "/organization/cancel-invitation",
    "/organization/update-member-role",
    "/organization/remove-member",
    "/organization/leave",
    // Unused Better Auth org read/active routes would bypass TenantGuard MFA checks.
    "/organization/get-full-organization",
    "/organization/list",
    "/organization/list-members",
    "/organization/list-invitations",
    "/organization/get-invitation",
    "/organization/set-active",
    "/organization/get-active-member",
    "/organization/get-active-member-role",
    // Self-service MFA disablement and secret URI re-export are disabled.
    "/two-factor/disable",
    "/two-factor/get-totp-uri",
  ],
  // Single authoritative rate limiter is enforced by AuthRateLimiterService / AuthThrottlerGuard.
  rateLimit: {
    enabled: false,
  },
  user: {
    additionalFields: {
      platformAdmin: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
        fieldName: "platform_admin",
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 24 hours
    freshAge: 60 * 15, // 15 minutes for sensitive actions (password change, etc.)
    additionalFields: {
      mfaVerified: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    autoSignIn: false,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 3600, // 1 hour
    revokeSessionsOnPasswordReset: true,
    password: {
      hash: async (password: string): Promise<string> => hashPassword(password),
      verify: async ({ hash, password }: { hash: string; password: string }): Promise<boolean> => {
        if (hash.startsWith("$argon2")) {
          return argon2.verify(hash, password).catch(() => false);
        }
        return verifyPassword({ hash, password });
      },
    },
    async sendResetPassword(data: {
      user: { id: string; email: string; name: string };
      token: string;
      url?: string;
    }) {
      const resetLink = `${frontendURL}/reset-password?token=${encodeURIComponent(data.token)}`;
      await dispatchLoggedAuthEmail({
        userId: data.user.id,
        kind: "password_reset",
        send: () =>
          emailService.sendResetPasswordEmail({
            to: data.user.email,
            url: resetLink,
            name: data.user.name,
          }),
      });
    },
    async onPasswordReset({ user }) {
      logger.info({ event: "auth.password_reset", userId: user.id }, "Password reset completed");
      await publishAuthRevocation({
        type: "session_revoked",
        userId: user.id,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: false,
    autoSignInAfterVerification: false,
    async sendVerificationEmail(data: {
      user: { id: string; email: string; name: string };
      token: string;
      url?: string;
    }) {
      const verifyLink = `${frontendURL}/verify-email?token=${encodeURIComponent(data.token)}`;
      await dispatchLoggedAuthEmail({
        userId: data.user.id,
        kind: "email_verification",
        send: () =>
          emailService.sendVerificationEmail({
            to: data.user.email,
            url: verifyLink,
            name: data.user.name,
          }),
      });
    },
  },
  advanced: {
    useSecureCookies,
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    },
    ipAddress: {
      ipAddressHeaders: shouldTrustProxy() ? ["x-forwarded-for", "x-real-ip"] : [],
      disableIpTracking: false,
      ...(parseTrustedProxies() ? { trustedProxies: parseTrustedProxies() } : {}),
    },
    database: {
      joins: true,
    },
    backgroundTasks: {
      handler: (promise: Promise<unknown>) => {
        void promise.catch((err) => {
          logger.error({ err }, "Better Auth background task failed");
        });
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (sessionData, authCtx) => {
          const isMfaVerified = Boolean(authCtx && MFA_VERIFY_PATHS.has(authCtx.path ?? ""));
          return {
            data: {
              ...sessionData,
              mfaVerified: isMfaVerified,
            },
          };
        },
        after: async (createdSession, authCtx) => {
          await prisma.user
            .update({
              where: { id: createdSession.userId },
              data: { last_login_at: new Date() },
            })
            .catch(() => undefined);

          logger.info(
            {
              event: createdSession.mfaVerified
                ? "auth.mfa_session_created"
                : "auth.session_created",
              userId: createdSession.userId,
              sessionId: createdSession.id,
              mfaVerified: Boolean(createdSession.mfaVerified),
            },
            "Auth session created",
          );

          if (
            authCtx &&
            MFA_VERIFY_PATHS.has(authCtx.path ?? "") &&
            createdSession.mfaVerified === true
          ) {
            // Invalidate any pre-enrollment / password-only sessions for this user across browsers.
            await revokeUnverifiedUserSessions(createdSession.userId, createdSession.id);
          }
        },
      },
      delete: {
        after: async (deletedSession) => {
          if (deletedSession?.userId && deletedSession?.id) {
            await publishAuthRevocation({
              type: "session_revoked",
              userId: deletedSession.userId,
              sessionId: deletedSession.id,
            });
            logger.info(
              {
                event: "auth.session_revoked",
                userId: deletedSession.userId,
                sessionId: deletedSession.id,
              },
              "Auth session revoked",
            );
          }
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // 1. Invite-only sign-up gate: requires the actual invitation ID credential matching email, status, and expiry.
      if (ctx.path === "/sign-up/email") {
        const rawInviteId =
          ctx.headers?.get("x-invitation-id") ?? ctx.request?.headers.get("x-invitation-id");
        const invitationId = typeof rawInviteId === "string" ? rawInviteId.trim() : "";

        if (!invitationId) {
          throw new APIError("FORBIDDEN", {
            code: "INVITATION_REQUIRED",
            message: "Registration is invite-only. A valid invitation credential is required.",
          });
        }

        const body = (ctx.body ?? {}) as { email?: unknown };
        const normalizedEmail =
          typeof body.email === "string" ? body.email.toLowerCase().trim() : "";

        const invitation = await prisma.invitation.findUnique({
          where: { id: invitationId },
        });

        if (!invitation || invitation.status !== "pending" || invitation.expiresAt <= new Date()) {
          throw new APIError("FORBIDDEN", {
            code: "INVALID_INVITATION",
            message: "Invalid or expired workspace invitation.",
          });
        }

        if (invitation.email.toLowerCase().trim() !== normalizedEmail) {
          throw new APIError("FORBIDDEN", {
            code: "invite_email_mismatch",
            message: "This invitation was issued to a different email address.",
          });
        }
      }

      // 2. Disable self-service MFA factor replacement once a verified factor exists,
      // and require an MFA-verified session to regenerate backup codes.
      if (ctx.path === "/two-factor/enable" || ctx.path === "/two-factor/generate-backup-codes") {
        const headers = ctx.headers ?? ctx.request?.headers;
        const activeSession =
          ctx.context.session ??
          (headers ? await auth.api.getSession({ headers }).catch(() => null) : null);
        const userId = activeSession?.user?.id;
        const userRecord = activeSession?.user as Record<string, unknown> | undefined;
        const sessionRecord = activeSession?.session as Record<string, unknown> | undefined;

        if (ctx.path === "/two-factor/enable" && userId) {
          const existingVerified = await prisma.twoFactor.findFirst({
            where: { userId, verified: true },
            select: { id: true },
          });
          if (existingVerified || userRecord?.twoFactorEnabled) {
            throw new APIError("FORBIDDEN", {
              code: "MFA_RESET_DISABLED",
              message: "Self-service MFA factor replacement is disabled for this pilot.",
            });
          }
        }

        if (
          ctx.path === "/two-factor/generate-backup-codes" &&
          userRecord?.twoFactorEnabled &&
          !sessionRecord?.mfaVerified
        ) {
          throw new APIError("FORBIDDEN", {
            code: "mfa_required",
            message: "A verified MFA session is required to regenerate backup codes.",
          });
        }
      }

      // 3. Reject email-verification token replay once the account is already verified.
      if (ctx.path === "/verify-email") {
        const token = extractVerifyEmailToken(ctx);
        const payload = token ? verifyVerificationJwtPayload(token, secret) : null;
        if (payload && !payload.updateTo) {
          const user = await prisma.user.findUnique({
            where: { email: payload.email.toLowerCase().trim() },
            select: { id: true, emailVerified: true },
          });
          if (user?.emailVerified && (!payload.userId || payload.userId === user.id)) {
            throw new APIError("BAD_REQUEST", {
              code: "EMAIL_ALREADY_VERIFIED",
              message: "Email address is already verified.",
            });
          }
        }
      }

      // 4. Force trustDevice = false on all 2FA verification endpoints.
      if (
        ctx.path === "/two-factor/verify-totp" ||
        ctx.path === "/two-factor/verify-backup-code" ||
        ctx.path === "/two-factor/verify-otp"
      ) {
        if (ctx.body && typeof ctx.body === "object") {
          (ctx.body as Record<string, unknown>).trustDevice = false;
        }
      }

      // 5. Gate unauthenticated /send-verification-email behind a valid signed intent.
      if (ctx.path === "/send-verification-email") {
        const headers = ctx.headers ?? ctx.request?.headers;
        const activeSession =
          ctx.context.session ??
          (headers ? await auth.api.getSession({ headers }).catch(() => null) : null);
        if (!activeSession?.user?.id) {
          const bodyEmail =
            typeof (ctx.body as { email?: unknown } | undefined)?.email === "string"
              ? (ctx.body as { email: string }).email.trim()
              : "";
          const rawExp = headers?.get("x-verify-email-exp") ?? "";
          const rawSig = headers?.get("x-verify-email-sig") ?? "";
          if (!verifyVerifyEmailIntent(bodyEmail, rawExp, rawSig)) {
            throw new APIError("FORBIDDEN", {
              code: "INVALID_VERIFY_INTENT",
              message: "A valid verification intent is required.",
            });
          }
        }
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.context.returned instanceof APIError || ctx.context.returned instanceof Error) {
        if (
          ctx.path === "/sign-in/email" &&
          ctx.context.returned instanceof APIError &&
          (ctx.context.returned.body as { code?: unknown } | undefined)?.code ===
            "EMAIL_NOT_VERIFIED"
        ) {
          const bodyEmail = (ctx.body as { email?: unknown } | undefined)?.email;
          if (typeof bodyEmail === "string" && bodyEmail.trim()) {
            const { exp, sig } = signVerifyEmailIntent(bodyEmail);
            ctx.setHeader("x-verify-email-exp", exp);
            ctx.setHeader("x-verify-email-sig", sig);
          }
        }
        return;
      }

      if (ctx.path === "/sign-in/email") {
        await handleSignInAfter(ctx);
        return;
      }

      if (ctx.path === "/sign-up/email") {
        const returnedUser = (
          ctx.context.returned as { user?: { id?: string; email?: string } } | undefined
        )?.user;
        if (returnedUser?.id) {
          logger.info({ event: "auth.signup", userId: returnedUser.id }, "Invited user signed up");
          const intentEmail =
            returnedUser.email ??
            (typeof (ctx.body as { email?: unknown } | undefined)?.email === "string"
              ? (ctx.body as { email: string }).email
              : "");
          if (intentEmail.trim()) {
            const { exp, sig } = signVerifyEmailIntent(intentEmail);
            ctx.setHeader("x-verify-email-exp", exp);
            ctx.setHeader("x-verify-email-sig", sig);
          }
        }
        return;
      }

      await handleSessionRevocationAfter(ctx);
      await handleMfaEnrollmentAfter(ctx);
    }),
  },
  plugins: [
    organization({
      ac,
      roles: {
        owner: ownerRole,
        admin: adminRole,
        employee: employeeRole,
      },
      allowUserToCreateOrganization: false,
      requireEmailVerificationOnInvitation: true,
      invitationExpiresIn: 60 * 60 * 24 * 7, // 7 days
      cancelPendingInvitationsOnReInvite: true,
      disableOrganizationDeletion: true,
      async sendInvitationEmail(data) {
        const inviteLink = `${frontendURL}/invite?token=${encodeURIComponent(data.id)}`;
        try {
          const sent = await emailService.sendOrganizationInvitationEmail({
            to: data.email,
            organizationName: data.organization.name,
            inviterName: data.inviter.user.name,
            inviteLink,
            role: data.role || "employee",
          });
          if (!sent) {
            logger.warn(
              { organizationId: data.organization.id },
              "Organization invitation email not delivered",
            );
          }
        } catch (err) {
          logger.error(
            { err, organizationId: data.organization.id },
            "Failed to send organization invitation email",
          );
        }
      },
    }),
    twoFactor({
      issuer: "AI Sales Manager",
      skipVerificationOnEnable: false,
      totpOptions: {
        digits: 6,
        period: 30,
      },
      backupCodeOptions: {
        amount: 10,
        length: 10,
        storeBackupCodes: "encrypted",
      },
      twoFactorCookieMaxAge: 600,
    }) as unknown as BetterAuthPlugin,
  ],
});

export type Auth = typeof auth;
