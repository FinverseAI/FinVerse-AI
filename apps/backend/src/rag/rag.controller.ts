import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { RagService } from './rag.service';

@Controller('api/rag')
export class RagController {
  constructor(private readonly rag: RagService) {}

  // News is public market content — no user scoping applies (the
  // service's newsForSymbol says so too) — so this endpoint carries
  // no session guard: the guest demo reads the same live Yahoo
  // headlines as a signed-in user, through the web forwarder. The
  // screen endpoints below DO scope to the caller (holdings +
  // watchlist), so they keep the guard. (Fix 9, 1 Dec 2026: the
  // guard used to sit on the whole controller, which 401'd every
  // guest news read and left the market card saying "No headlines
  // right now".)
  @Get('news/:symbol')
  @Header('Cache-Control', 'private, no-store')
  news(@Param('symbol') symbol: string) {
    return this.rag.newsForSymbol(symbol);
  }

  @Get('screen')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  marketSnapshot(@Req() request: AuthenticatedRequest) {
    return this.rag.marketSnapshot(request.userId);
  }

  @Post('screen')
  @UseGuards(SessionGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  screen(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.rag.screen(request.userId, body);
  }
}
