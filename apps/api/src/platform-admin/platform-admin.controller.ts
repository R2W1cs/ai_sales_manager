import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";

import type { ProvisionBusinessResponse, ReissueOwnerInvitationResponse } from "@app/shared";

import { AuthThrottlerGuard } from "../auth";
import type { TenantRequest } from "../platform/security/tenant.guard";
import { PlatformAdminGuard } from "./platform-admin.guard";
import { PlatformAdminService, type ResetMemberMfaResponse } from "./platform-admin.service";
import { PlatformProvisioningService } from "./platform-provisioning.service";

function requireIdempotencyKey(idempotencyKey?: string): string {
  if (
    !idempotencyKey ||
    typeof idempotencyKey !== "string" ||
    idempotencyKey.trim().length === 0 ||
    idempotencyKey.length > 128
  ) {
    throw new BadRequestException({
      error: {
        code: "validation_error",
        message: "Idempotency-Key header is required (max 128 characters)",
      },
    });
  }
  return idempotencyKey.trim();
}

@Controller("api/v1/platform")
@UseGuards(PlatformAdminGuard)
export class PlatformAdminController {
  constructor(
    private readonly platformAdminService: PlatformAdminService,
    private readonly platformProvisioningService: PlatformProvisioningService,
  ) {}

  @Get("overview")
  overview() {
    return this.platformAdminService.overview();
  }

  @Get("businesses/:id")
  business(@Param("id") id: string) {
    return this.platformAdminService.business(id);
  }

  @Post("businesses")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(AuthThrottlerGuard)
  provisionBusiness(
    @Body() body: unknown,
    @Req() req: TenantRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ): Promise<ProvisionBusinessResponse> {
    const validKey = requireIdempotencyKey(idempotencyKey);
    return this.platformProvisioningService.provisionBusiness(
      { id: req.user?.id || req.user?.sub || "", name: req.user?.name },
      body,
      validKey,
    );
  }

  @Post("businesses/:id/owner-invitation")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthThrottlerGuard)
  reissueOwnerInvitation(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ): Promise<ReissueOwnerInvitationResponse> {
    const validKey = requireIdempotencyKey(idempotencyKey);
    return this.platformProvisioningService.reissueOwnerInvitation(
      id,
      { id: req.user?.id || req.user?.sub || "", name: req.user?.name },
      body,
      validKey,
    );
  }

  @Post("businesses/:id/members/:userId/mfa/reset")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthThrottlerGuard)
  resetMemberMfa(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ): Promise<ResetMemberMfaResponse> {
    const validKey = requireIdempotencyKey(idempotencyKey);
    return this.platformAdminService.resetMemberMfa(
      id,
      userId,
      req.user?.id || req.user?.sub || "",
      body,
      validKey,
    );
  }
}
