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

export async function resendVerificationEmailSafe(
  email: string,
  safeRedirect: Route | null,
): Promise<{ error?: unknown }> {
  try {
    const origin = globalThis.location?.origin ?? "";
    const callbackURL = safeRedirect
      ? `${origin}/login?redirect=${encodeURIComponent(safeRedirect)}`
      : `${origin}/login`;
    const res = await authClient.sendVerificationEmail({
      email,
      callbackURL,
    });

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

export function buildVerifyReturnPath(initialEmail: string, safeRedirect: Route | null): string {
  const params = new URLSearchParams();
  if (initialEmail) {
    params.set("email", initialEmail);
  }
  if (safeRedirect) {
    params.set("redirect", safeRedirect);
  }
  const qs = params.toString();
  return qs ? `/verify-email?${qs}` : "/verify-email";
}

export type VerifyEmailViewModel =
  | { kind: "verifying" }
  | { kind: "already_verified_token"; actionHref: Route; useContinueLabel: boolean }
  | { kind: "already_verified_session"; actionHref: Route; email: string }
  | { kind: "different_account"; currentEmail: string; targetEmail: string; continueHref: Route }
  | { kind: "success"; loginHref: Route }
  | { kind: "resend"; isError: boolean; email: string; loginHref: Route };

export function deriveVerifyEmailViewModel(params: {
  token: string;
  initialEmail: string;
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

  if (params.status === "verifying" || (!params.token && params.authLoading)) {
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

  const fallbackEmail =
    params.initialEmail ||
    (!isDifferentAccount && params.sessionUser ? params.sessionUser.email : "");

  return {
    kind: "resend",
    isError: params.status === "error",
    email: params.customResendEmail ?? fallbackEmail,
    loginHref,
  };
}
