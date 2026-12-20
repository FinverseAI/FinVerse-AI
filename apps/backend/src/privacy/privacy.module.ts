import { Module } from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard';
import { MaintenanceController, PrivacyController } from './privacy.controller';
import { PrivacyService } from './privacy.service';

@Module({
  controllers: [PrivacyController, MaintenanceController],
  providers: [PrivacyService, SessionGuard],
})
export class PrivacyModule {}
