import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Device } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { verifyDeviceSecret } from './device-secret';

export type DeviceRequest = Request & {
  device: Device;
  deviceId: string;
};

/**
 * DeviceGuard (app sync v1): authenticates the phone by its device
 * token — X-Device-Id + X-Device-Secret headers — against the stored
 * scrypt hash. It deliberately bypasses SessionGuard: there is no
 * Google session cookie and no web Origin on a phone sync call, so
 * this guard must never be combined with SessionGuard on the same
 * controller. Unknown device or bad secret is 401 either way, so a
 * caller cannot probe which half was wrong.
 */
@Injectable()
export class DeviceGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<DeviceRequest>();
    const deviceId = request.headers['x-device-id'];
    const secret = request.headers['x-device-secret'];
    if (typeof deviceId !== 'string' || !deviceId) {
      throw new UnauthorizedException('Unknown device. Register first.');
    }
    if (typeof secret !== 'string' || !secret) {
      throw new UnauthorizedException('Unknown device. Register first.');
    }
    const device = await this.prisma.device.findUnique({
      where: { device_id: deviceId },
    });
    if (!device || !verifyDeviceSecret(secret, device.secret_hash)) {
      throw new UnauthorizedException('Unknown device. Register first.');
    }
    request.device = device;
    request.deviceId = device.device_id;
    return true;
  }
}
