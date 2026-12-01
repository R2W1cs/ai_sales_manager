import { Module } from "@nestjs/common";

import { AuthModule } from "../auth";
import { BusinessesModule } from "../businesses";
import { PlatformAdminController } from "./platform-admin.controller";
import { PlatformAdminGuard } from "./platform-admin.guard";
import { PlatformAdminService } from "./platform-admin.service";
import { PlatformProvisioningService } from "./platform-provisioning.service";

@Module({
  imports: [AuthModule, BusinessesModule],
  controllers: [PlatformAdminController],
  providers: [PlatformAdminGuard, PlatformAdminService, PlatformProvisioningService],
})
export class PlatformAdminModule {}
