import { Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { assertMaintenanceSecret } from '../privacy/maintenance-secret';
import { MAINTENANCE_CRON_SECRET_HEADER } from '../privacy/privacy.constants';
import { ReconciliationService } from './reconciliation.service';

/**
 * Week 8: scheduled payments jobs, called by Render cron jobs on the
 * private network with the MAINTENANCE_CRON_SECRET header. No session:
 * they act on every user's orders.
 *  - POST /api/maintenance/payments/sweep      every 15 minutes
 *  - POST /api/maintenance/payments/reconcile  once a day
 */
@Controller('api/maintenance/payments')
export class ReconciliationController {
  constructor(
    private readonly reconciliation: ReconciliationService,
    private readonly config: ConfigService,
  ) {}

  @Post('sweep')
  @HttpCode(200)
  sweep(@Headers(MAINTENANCE_CRON_SECRET_HEADER) presented?: string) {
    assertMaintenanceSecret(this.config, presented, 'Payments sweep');
    return this.reconciliation.sweep();
  }

  @Post('reconcile')
  @HttpCode(200)
  reconcile(@Headers(MAINTENANCE_CRON_SECRET_HEADER) presented?: string) {
    assertMaintenanceSecret(this.config, presented, 'Payments reconciliation');
    return this.reconciliation.reconcile();
  }
}
