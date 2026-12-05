import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarketAlertsCronController } from './market.alerts-cron.controller';
import { MarketService } from './market.service';

/**
 * Unit tests for the cron controller's secret gate (item 12). The
 * happy path — secret present, evaluation runs — is covered end to
 * end in market.http.spec.ts; these cover the cases that need a
 * differently-configured ConfigService.
 */
describe('MarketAlertsCronController', () => {
  const market = {
    evaluateAlertsForAll: jest.fn(),
  };
  const controllerWithSecret = (secret: string | undefined) =>
    new MarketAlertsCronController(
      market as unknown as MarketService,
      { get: () => secret } as unknown as ConfigService,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    market.evaluateAlertsForAll.mockResolvedValue({
      evaluatedAt: new Date().toISOString(),
      usersWithAlerts: 0,
      usersEvaluated: 0,
      usersFailed: 0,
      firedCount: 0,
      fired: [],
      perUser: [],
    });
  });

  it('refuses everything with 503 when ALERTS_CRON_SECRET is not set', () => {
    const controller = controllerWithSecret(undefined);
    expect(() => controller.evaluateAll('anything')).toThrow(
      ServiceUnavailableException,
    );
    expect(market.evaluateAlertsForAll).not.toHaveBeenCalled();
  });

  it('refuses everything with 503 when the secret is an empty string', () => {
    const controller = controllerWithSecret('');
    expect(() => controller.evaluateAll('')).toThrow(
      ServiceUnavailableException,
    );
    expect(market.evaluateAlertsForAll).not.toHaveBeenCalled();
  });

  it('rejects a non-string header value', () => {
    const controller = controllerWithSecret('test-cron-secret');
    expect(() => controller.evaluateAll(['test-cron-secret', 'other'])).toThrow(
      UnauthorizedException,
    );
    expect(market.evaluateAlertsForAll).not.toHaveBeenCalled();
  });

  it('evaluates with the correct secret', async () => {
    const controller = controllerWithSecret('test-cron-secret');
    const result = await controller.evaluateAll('test-cron-secret');
    expect(market.evaluateAlertsForAll).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ usersWithAlerts: 0, firedCount: 0 });
  });
});
