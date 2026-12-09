import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { DeviceGuard, type DeviceRequest } from './device.guard';
import { AppSyncService } from './app-sync.service';

/**
 * App sync v1 — device-token endpoints for the local-first phone app.
 * No SessionGuard anywhere on this controller: the phone has no
 * Google session cookie and no web Origin, so DeviceGuard is the
 * only auth here. Registration is unauthenticated (and rate-limited
 * in the service); sync and revoke require a valid device token.
 */
@Controller('api/app')
export class AppSyncController {
  constructor(private readonly sync: AppSyncService) {}

  @Post('devices')
  @Header('Cache-Control', 'private, no-store')
  register(@Body() body: unknown, @Req() request: Request) {
    return this.sync.registerDevice(body, clientIp(request));
  }

  @Post('sync')
  @HttpCode(200)
  @UseGuards(DeviceGuard)
  @Header('Cache-Control', 'private, no-store')
  push(
    @Req() request: DeviceRequest,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.sync.sync(request.device, body, idempotencyKey);
  }

  @Delete('devices/:deviceId')
  @UseGuards(DeviceGuard)
  @Header('Cache-Control', 'private, no-store')
  revoke(
    @Req() request: DeviceRequest,
    @Param('deviceId') deviceId: string,
  ) {
    // A device can only revoke itself — never another device's token.
    if (deviceId !== request.device.device_id) {
      throw new ForbiddenException('You can only remove your own device.');
    }
    return this.sync.deleteDevice(request.device);
  }
}

/**
 * The phone's address: the first hop of X-Forwarded-For (the web
 * forwarder passes the incoming header through), else the direct
 * peer. Used only as the registration rate-limit key.
 */
function clientIp(request: Request): string {
  const forwarded = request.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0]?.trim()
      : undefined;
  if (first) return first;
  return request.ip ?? 'unknown';
}
