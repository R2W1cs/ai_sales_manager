import { apiClient } from "@/lib/api-client";
import type { ProvisionBusinessResponse, ReissueOwnerInvitationResponse } from "@app/shared";

export function generateOperatorIdempotencyKey(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatRoleLabel(
  tRoles: (key: "owner" | "admin" | "employee") => string,
  role: string,
): string {
  if (role === "owner" || role === "admin" || role === "employee") {
    return tRoles(role);
  }
  return tRoles("employee");
}

export interface IdempotencyRecord {
  signature: string;
  key: string;
}

export function resolveIdempotencyKey(
  current: IdempotencyRecord | null,
  signature: string,
  prefix: string,
): { key: string; record: IdempotencyRecord } {
  if (current && current.signature === signature) {
    return { key: current.key, record: current };
  }
  const key = generateOperatorIdempotencyKey(prefix);
  return { key, record: { signature, key } };
}

export async function provisionBusinessSafe(
  payload: Record<string, unknown>,
  idempotencyKey: string,
  fallbackError: string,
): Promise<{ data?: ProvisionBusinessResponse; error?: string }> {
  try {
    const data = await apiClient.post<ProvisionBusinessResponse>(
      "/api/v1/platform/businesses",
      payload,
      { headers: { "Idempotency-Key": idempotencyKey } },
    );
    return { data };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : fallbackError };
  }
}

export async function reissueOwnerInviteSafe(
  businessId: string,
  ownerEmail: string,
  idempotencyKey: string,
  fallbackError: string,
): Promise<{ data?: ReissueOwnerInvitationResponse; error?: string }> {
  try {
    const data = await apiClient.post<ReissueOwnerInvitationResponse>(
      `/api/v1/platform/businesses/${businessId}/owner-invitation`,
      { ownerEmail },
      { headers: { "Idempotency-Key": idempotencyKey } },
    );
    return { data };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : fallbackError };
  }
}
