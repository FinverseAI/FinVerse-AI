import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { SessionGuard } from '../auth/session.guard';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { CompanionService } from './companion.service';

/** The request header carrying the companion scheduler secret. */
export const COMPANION_CRON_SECRET_HEADER = 'x-companion-cron-secret';

/** The signed-in user's companion: updates, memories and chat. */
@Controller('api/companion')
@UseGuards(SessionGuard)
export class CompanionController {
  constructor(private readonly companion: CompanionService) {}

  @Get('updates')
  @Header('Cache-Control', 'private, no-store')
  updates(@Req() request: AuthenticatedRequest) {
    return this.companion.updates(request.userId);
  }

  @Post('updates/read-all')
  @HttpCode(200)
  markAllRead(@Req() request: AuthenticatedRequest) {
    return this.companion.markAllRead(request.userId);
  }

  @Post('updates/:id/read')
  @HttpCode(200)
  markRead(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.companion.markRead(request.userId, id);
  }

  @Post('updates/:id/dismiss')
  @HttpCode(200)
  dismiss(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.companion.dismiss(request.userId, id);
  }

  @Get('memories')
  @Header('Cache-Control', 'private, no-store')
  memories(@Req() request: AuthenticatedRequest) {
    return this.companion.memories(request.userId);
  }

  @Post('memories')
  addMemory(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.companion.addMemory(request.userId, body);
  }

  @Delete('memories/:id')
  deleteMemory(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.companion.deleteMemory(request.userId, id);
  }

  @Get('messages')
  @Header('Cache-Control', 'private, no-store')
  messages(@Req() request: AuthenticatedRequest) {
    return this.companion.messages(request.userId);
  }

  @Delete('messages')
  clearMessages(@Req() request: AuthenticatedRequest) {
    return this.companion.clearMessages(request.userId);
  }

  @Post('chat')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  chat(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.companion.chat(request.userId, body);
  }
}

/**
 * Cron-callable daily run. Deliberately NOT behind SessionGuard: a
 * scheduler has no user session, so the shared secret in
 * COMPANION_CRON_SECRET is the auth, compared in constant time. With no
 * secret configured the endpoint refuses everything (503) — and the
 * companion still works, because each user's first visit of the day
 * builds that day's updates (CompanionService.ensureToday).
 */
@Controller('api/companion')
export class CompanionCronController {
  constructor(
    private readonly companion: CompanionService,
    private readonly config: ConfigService,
  ) {}

  @Post('run-daily')
  @HttpCode(200)
  runDaily(@Headers(COMPANION_CRON_SECRET_HEADER) presented?: string) {
    const expected = this.config.get<string>('COMPANION_CRON_SECRET');
    if (!expected) {
      throw new ServiceUnavailableException(
        'Companion scheduler is not configured. Set COMPANION_CRON_SECRET on the server.',
      );
    }
    if (
      typeof presented !== 'string' ||
      presented.length !== expected.length ||
      !timingSafeEqual(Buffer.from(presented), Buffer.from(expected))
    ) {
      throw new UnauthorizedException('Invalid companion scheduler secret.');
    }
    return this.companion.runDaily();
  }
}
