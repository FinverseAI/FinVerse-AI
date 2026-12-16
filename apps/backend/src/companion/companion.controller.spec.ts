import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { CompanionCronController } from './companion.controller';
import type { CompanionService } from './companion.service';

describe('CompanionCronController', () => {
  function controller(secret?: string) {
    const runDaily = jest.fn().mockResolvedValue({ users: 2, failed: 0 });
    const ctl = new CompanionCronController(
      { runDaily } as unknown as CompanionService,
      {
        get: (key: string) =>
          key === 'COMPANION_CRON_SECRET' ? secret : undefined,
      } as unknown as ConfigService,
    );
    return { ctl, runDaily };
  }

  it('refuses everything when no secret is configured', () => {
    const { ctl, runDaily } = controller(undefined);
    expect(() => ctl.runDaily('anything')).toThrow(ServiceUnavailableException);
    expect(runDaily).not.toHaveBeenCalled();
  });

  it('refuses a missing or wrong secret', () => {
    const { ctl, runDaily } = controller('s3cret-value');
    expect(() => ctl.runDaily(undefined)).toThrow(UnauthorizedException);
    expect(() => ctl.runDaily('s3cret-valuX')).toThrow(UnauthorizedException);
    expect(() => ctl.runDaily('short')).toThrow(UnauthorizedException);
    expect(runDaily).not.toHaveBeenCalled();
  });

  it('runs the day with the right secret', async () => {
    const { ctl, runDaily } = controller('s3cret-value');
    await expect(ctl.runDaily('s3cret-value')).resolves.toEqual({
      users: 2,
      failed: 0,
    });
    expect(runDaily).toHaveBeenCalledTimes(1);
  });
});
