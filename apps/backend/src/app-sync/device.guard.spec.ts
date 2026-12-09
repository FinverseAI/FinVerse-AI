import { UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DeviceGuard, type DeviceRequest } from './device.guard';
import { hashDeviceSecret } from './device-secret';

function buildContext(headers: Record<string, string | undefined>) {
  const request = { headers } as unknown as DeviceRequest;
  return {
    request,
    switchToHttp: () => ({ getRequest: () => request }),
  } as any;
}

describe('DeviceGuard', () => {
  const storedHash = hashDeviceSecret('phone-secret');
  const deviceRow = {
    device_id: 'dev_abc123',
    secret_hash: storedHash,
    owner_user_id: 'owner-1',
    revision: 0,
  };
  const findUnique = jest.fn().mockResolvedValue(deviceRow);
  const prisma = {
    device: {
      findUnique,
    },
  } as unknown as PrismaService;
  const guard = new DeviceGuard(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    // clearAllMocks does not reset implementations, so the
    // mockResolvedValue(null) set by the unknown-device test would
    // otherwise leak into the tests after it — restore the default.
    (prisma.device.findUnique as jest.Mock).mockResolvedValue(deviceRow);
  });

  it('rejects a call with no device headers', async () => {
    await expect(guard.canActivate(buildContext({}))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('rejects an unknown device id', async () => {
    (prisma.device.findUnique as jest.Mock).mockResolvedValue(null);
    await expect(
      guard.canActivate(
        buildContext({
          'x-device-id': 'dev_nope',
          'x-device-secret': 'phone-secret',
        }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a wrong secret for a known device', async () => {
    await expect(
      guard.canActivate(
        buildContext({
          'x-device-id': 'dev_abc123',
          'x-device-secret': 'wrong-secret',
        }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts the right secret and attaches the device to the request', async () => {
    const context = buildContext({
      'x-device-id': 'dev_abc123',
      'x-device-secret': 'phone-secret',
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(context.request.device.device_id).toBe('dev_abc123');
    expect(context.request.deviceId).toBe('dev_abc123');
  });
});
