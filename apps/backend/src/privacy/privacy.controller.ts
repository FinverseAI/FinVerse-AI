import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SessionGuard } from '../auth/session.guard';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { assertMaintenanceSecret } from './maintenance-secret';
import { MAINTENANCE_CRON_SECRET_HEADER } from './privacy.constants';
import { PrivacyService } from './privacy.service';

/** Week 3 (20 Dec 2026): consent and "download my data". */
@Controller('api')
@UseGuards(SessionGuard)
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('consent')
  @Header('Cache-Control', 'private, no-store')
  status(@Req() request: AuthenticatedRequest) {
    return this.privacy.consentStatus(request.userId);
  }

  @Post('consent')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  accept(
    @Req() request: AuthenticatedRequest,
    @Body() body: { policyVersion?: unknown } | undefined,
  ) {
    return this.privacy.acceptConsent(request.userId, body?.policyVersion);
  }

  /** Week 5: in-app beta feedback. */
  @Post('feedback')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  feedback(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.privacy.saveFeedback(request.userId, body);
  }

  /** Week 7: recent sign-ins, password and 2FA changes, exports. */
  @Get('account/activity')
  @Header('Cache-Control', 'private, no-store')
  activity(@Req() request: AuthenticatedRequest) {
    return this.privacy.activity(request.userId);
  }

  @Get('account/export')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Disposition', 'attachment; filename="finverse-my-data.json"')
  export(@Req() request: AuthenticatedRequest) {
    return this.privacy.exportData(request.userId);
  }
}

/**
 * The retention job, called once a day by a scheduler (for example a
 * Render cron job) with the MAINTENANCE_CRON_SECRET header. No session:
 * it acts on every user's expired rows.
 */
@Controller('api/maintenance')
export class MaintenanceController {
  constructor(
    private readonly privacy: PrivacyService,
    private readonly config: ConfigService,
  ) {}

  @Post('retention')
  @HttpCode(200)
  retention(@Headers(MAINTENANCE_CRON_SECRET_HEADER) presented?: string) {
    assertMaintenanceSecret(this.config, presented, 'Retention job');
    return this.privacy.runRetention();
  }
}
