import { z } from "zod";

import type { MemberRoleSchema } from "../enums";

export const OperatorOwnerEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255, "Owner email must not exceed 255 characters")
  .pipe(z.email("Valid owner email is required"));

/**
 * POST /api/v1/platform/businesses request schema (operator-only client provisioning).
 */
export const ProvisionBusinessSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Store name is required")
    .max(100, "Store name must not exceed 100 characters"),
  ownerEmail: OperatorOwnerEmailSchema,
  industry: z
    .string()
    .trim()
    .min(1, "Industry is required")
    .max(80, "Industry must not exceed 80 characters")
    .default("fashion"),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Country must be a 2-letter ISO code")
    .default("TN"),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code")
    .default("TND"),
  timezone: z.string().trim().min(1).max(64).default("Africa/Tunis"),
  defaultLanguage: z.enum(["fr", "ar"]).default("fr"),
  planCode: z.enum(["starter", "growth", "scale"]).default("starter"),
  trialDays: z.number().int().min(7).max(365).default(30),
});

export type ProvisionBusinessDto = z.infer<typeof ProvisionBusinessSchema>;
export type ProvisionBusinessInput = z.input<typeof ProvisionBusinessSchema>;

/**
 * POST /api/v1/platform/businesses/:id/owner-invitation request schema.
 */
export const ReissueOwnerInvitationSchema = z.object({
  ownerEmail: OperatorOwnerEmailSchema,
});

export type ReissueOwnerInvitationDto = z.infer<typeof ReissueOwnerInvitationSchema>;

export interface PlatformPendingInvitationDto {
  id: string;
  email: string;
  role: z.infer<typeof MemberRoleSchema>;
  expiresAt: string;
  createdAt: string;
  inviteUrl: string;
}

export interface PlatformOnboardingSummaryDto {
  businessCreated: boolean;
  channelConnected: boolean;
  productsImported: boolean;
  aiConfigured: boolean;
  playgroundPassed: boolean;
  approvalTrialPassed: boolean;
  handoffAcknowledged: boolean;
  aiActivated: boolean;
}

export interface ProvisionBusinessResponse {
  business: {
    id: string;
    name: string;
    industry: string;
    country: string;
    currency: string;
    language: string;
    timezone: string;
    createdAt: string;
  };
  subscription: {
    planCode: string;
    planName: string;
    status: string;
    periodEnd: string;
  };
  invitation: PlatformPendingInvitationDto;
  inviteUrl: string;
  emailSent: boolean;
}

export interface ReissueOwnerInvitationResponse {
  invitation: PlatformPendingInvitationDto;
  inviteUrl: string;
  emailSent: boolean;
}
