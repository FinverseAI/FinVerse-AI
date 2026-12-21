import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';

/**
 * Checks the MAINTENANCE_CRON_SECRET header for scheduled jobs
 * (retention, payments reconciliation and sweep). Constant-time compare;
 * 503 when the server has no secret configured.
 */
export function assertMaintenanceSecret(
  config: ConfigService,
  presented: string | undefined,
  job: string,
): void {
  const expected = config.get<string>('MAINTENANCE_CRON_SECRET');
  if (!expected) {
    throw new ServiceUnavailableException(
      `${job} is not configured. Set MAINTENANCE_CRON_SECRET on the server.`,
    );
  }
  if (
    typeof presented !== 'string' ||
    presented.length !== expected.length ||
    !timingSafeEqual(Buffer.from(presented), Buffer.from(expected))
  ) {
    throw new UnauthorizedException('Invalid maintenance secret.');
  }
}
