import {
  Controller,
  Header,
  Headers,
  HttpCode,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { MarketService } from './market.service';

/** The request header carrying the shared cron secret. */
export const ALERTS_CRON_SECRET_HEADER = 'x-alerts-cron-secret';

/**
 * Cron-callable price-alert evaluation (item 12).
 *
 * Deliberately NOT behind SessionGuard: an external cron caller has
 * no user session, so the shared secret in ALERTS_CRON_SECRET is the
 * auth. The secret is compared in constant time; when it is not
 * configured on the server the endpoint refuses everything with a
 * 503 instead of ever evaluating unauthenticated.
 *
 * The backend is internal-only on Render (localhost:3001 inside the
 * single service) — the public entry point is the web forwarder
 * route POST /api/market/alerts/evaluate-all, which passes the
 * caller's secret header through to this endpoint. See
 * hidden_files/alerts-scheduler.md for the trigger setup.
 */
@Controller('api')
export class MarketAlertsCronController {
  constructor(
    private readonly market: MarketService,
    private readonly config: ConfigService,
  ) {}

  @Post('market/alerts/evaluate-all')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  evaluateAll(
    @Headers(ALERTS_CRON_SECRET_HEADER)
    presented: string | string[] | undefined,
  ) {
    const expected = this.config.get<string>('ALERTS_CRON_SECRET');
    if (!expected) {
      throw new ServiceUnavailableException(
        'Alerts scheduler is not configured. Set ALERTS_CRON_SECRET on the server.',
      );
    }
    if (
      typeof presented !== 'string' ||
      presented.length !== expected.length ||
      !timingSafeEqual(Buffer.from(presented), Buffer.from(expected))
    ) {
      throw new UnauthorizedException('Invalid alerts scheduler secret.');
    }
    return this.market.evaluateAlertsForAll();
  }
}
