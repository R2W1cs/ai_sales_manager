import type { Route } from "next";

import { ApiClientError } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { resolvePostAuthDestination } from "@/lib/safe-redirect";
import type { UserDto } from "@app/shared";

const pendingVerifyRequests = new Map<string, Promise<{ error?: unknown }>>();

export function verifyEmailTokenSafe(token: string): Promise<{ error?: unknown }> {
  const existing = pendingVerifyRequests.get(token);
  if (existing) {
    return existing;
  }

  const request = (async () => {
    try {
      const res = await authClient.verifyEmail({ query: { token } });
      if (res.error) {
        return {
          error: new ApiClientError(
            res.error.status ?? 400,
            res.error.code ?? "INVALID_TOKEN",
            res.error.message ?? "Invalid verification token",
          ),
        };
      }
      return {};
    } catch (err) {
      return { error: err };
    }
  })();

  pendingVerifyRequests.set(token, request);
  return request;
}

export async function verifyEmailIntentSafe(
  email: string,
  exp: string,
  sig: string,
): Promise<boolean> {
  if (!isValidVerifyEmailParam(email) || !exp || !sig) {
    return false;
  }
  try {
    const params = new URLSearchParams({
      email: email.trim(),
      exp,
      sig,
    });
    const res = await fetch(`/api/auth/verify-email-intent?${params.toString()}`, {
      credentials: "include",
    });
    if (!res.ok) {
      return false;
    }
    const data = (await res.json()) as { valid?: boolean };
    return Boolean(data.valid);
  } catch {
    return false;
  }
}

export async function resendVerificationEmailSafe(
  email: string,
  safeRedirect: Route | null,
  intent?: { exp?: string; sig?: string },
): Promise<{ error?: unknown }> {
  try {
    const origin = globalThis.location?.origin ?? "";
    const callbackURL = safeRedirect
      ? `${origin}/login?redirect=${encodeURIComponent(safeRedirect)}`
      : `${origin}/login`;
    const headers: Record<string, string> = {};
    if (intent?.exp && intent?.sig) {
      headers["x-verify-email-exp"] = intent.exp;
      headers["x-verify-email-sig"] = intent.sig;
    }
    const res = await authClient.sendVerificationEmail(
      {
        email,
        callbackURL,
      },
      Object.keys(headers).length > 0 ? { headers } : undefined,
    );

    if (res.error) {
      return {
        error: new ApiClientError(
          res.error.status ?? 400,
          res.error.code ?? "validation_error",
          res.error.message ?? "Unable to send verification email",
        ),
      };
    }

    return {};
  } catch (err) {
    return { error: err };
  }
}

export function resolveAuthenticatedDestination(params: {
  mfaSetupRequired: boolean;
  mfaChallengeRequired: boolean;
  platformAdmin?: boolean;
  membershipsCount: number;
  safeRedirect: Route | null;
  search: string;
}): Route {
  if (params.mfaSetupRequired) {
    return (
      params.safeRedirect
        ? `/2fa/setup?redirect=${encodeURIComponent(params.safeRedirect)}`
        : "/2fa/setup"
    ) as Route;
  }
  if (params.mfaChallengeRequired) {
    return (
      params.safeRedirect ? `/2fa?redirect=${encodeURIComponent(params.safeRedirect)}` : "/2fa"
    ) as Route;
  }
  return resolvePostAuthDestination({
    platformAdmin: params.platformAdmin,
    membershipsCount: params.membershipsCount,
    continuation: params.safeRedirect,
    search: params.search,
  });
}

export function getErrorCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    return String((err as { code?: unknown }).code ?? "");
  }
  return "";
}

export function buildVerifyReturnPath(
  initialEmail: string,
  safeRedirect: Route | null,
  intent?: { exp?: string; sig?: string },
): string {
  const params = new URLSearchParams();
  if (initialEmail) {
    params.set("email", initialEmail);
  }
  if (intent?.exp && intent?.sig) {
    params.set("exp", intent.exp);
    params.set("sig", intent.sig);
  }
  if (safeRedirect) {
    params.set("redirect", safeRedirect);
  }
  const qs = params.toString();
  return qs ? `/verify-email?${qs}` : "/verify-email";
}

const EMAIL_PARAM_PATTERN = /^[^\s@"]+@[^\s@"]+\.[^\s@"]+$/;

export function isValidVerifyEmailParam(rawEmail: string): boolean {
  const trimmed = rawEmail.trim();
  return trimmed.length > 0 && trimmed.length <= 255 && EMAIL_PARAM_PATTERN.test(trimmed);
}

export type VerifyEmailViewModel =
  | { kind: "verifying" }
  | { kind: "already_verified_token"; actionHref: Route; useContinueLabel: boolean }
  | { kind: "already_verified_session"; actionHref: Route; email: string }
  | { kind: "different_account"; currentEmail: string; targetEmail: string; continueHref: Route }
  | { kind: "success"; loginHref: Route }
  | { kind: "missing_params"; isError: boolean; loginHref: Route }
  | { kind: "resend"; isError: boolean; email: string; loginHref: Route };

export function deriveVerifyEmailViewModel(params: {
  token: string;
  initialEmail: string;
  intentStatus?: "checking" | "valid" | "invalid";
  safeRedirect: Route | null;
  search: string;
  status: "verifying" | "success" | "error" | "resend";
  tokenError: unknown;
  customResendEmail: string | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  mfaSetupRequired: boolean;
  mfaChallengeRequired: boolean;
  membershipsCount: number;
  sessionUser: UserDto | null;
}): VerifyEmailViewModel {
  const loginHref = (
    params.safeRedirect ? `/login?redirect=${encodeURIComponent(params.safeRedirect)}` : "/login"
  ) as Route;

  if (
    params.status === "verifying" ||
    (!params.token && (params.authLoading || params.intentStatus === "checking"))
  ) {
    return { kind: "verifying" };
  }

  const continueHref =
    params.isAuthenticated && params.sessionUser
      ? resolveAuthenticatedDestination({
          mfaSetupRequired: params.mfaSetupRequired,
          mfaChallengeRequired: params.mfaChallengeRequired,
          platformAdmin: params.sessionUser.platformAdmin,
          membershipsCount: params.membershipsCount,
          safeRedirect: params.safeRedirect,
          search: params.search,
        })
      : null;

  if (params.status === "error" && getErrorCode(params.tokenError) === "EMAIL_ALREADY_VERIFIED") {
    return {
      kind: "already_verified_token",
      actionHref: continueHref ?? loginHref,
      useContinueLabel: Boolean(continueHref),
    };
  }

  const normalizedInitial = params.initialEmail.toLowerCase();
  const normalizedSession = params.sessionUser?.email.toLowerCase().trim() ?? "";
  const isDifferentAccount =
    !params.token &&
    params.isAuthenticated &&
    Boolean(normalizedInitial) &&
    Boolean(normalizedSession) &&
    normalizedInitial !== normalizedSession;

  if (isDifferentAccount && params.sessionUser && continueHref) {
    return {
      kind: "different_account",
      currentEmail: params.sessionUser.email,
      targetEmail: params.initialEmail,
      continueHref,
    };
  }

  if (
    !params.token &&
    params.isAuthenticated &&
    params.sessionUser?.emailVerified &&
    continueHref
  ) {
    return {
      kind: "already_verified_session",
      actionHref: continueHref,
      email: params.sessionUser.email,
    };
  }

  if (params.status === "success") {
    return { kind: "success", loginHref };
  }

  if (!isValidVerifyEmailParam(params.initialEmail) || params.intentStatus !== "valid") {
    return {
      kind: "missing_params",
      isError: params.status === "error",
      loginHref,
    };
  }

  return {
    kind: "resend",
    isError: params.status === "error",
    email: params.initialEmail.trim(),
    loginHref,
  };
}
