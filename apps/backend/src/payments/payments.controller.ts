import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { PaymentsService } from './payments.service';

/**
 * Cashfree payment endpoints (Phase A — Foundation).
 *
 * The order and status routes are session-guarded like every other
 * mutating/user-scoped route. The webhook route deliberately has NO
 * guard: Cashfree's servers call it with no user session — its
 * authentication is the HMAC signature over the raw body, verified in
 * the service before anything is trusted.
 */
@Controller('api/payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('order')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  createOrder(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.createOrder(request.userId, body, idempotencyKey);
  }

  @Post('webhook')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  webhook(
    @Req() request: Request & { rawBody?: Buffer },
    @Headers('x-webhook-signature') signature?: string,
    @Headers('x-webhook-timestamp') timestamp?: string,
  ) {
    return this.payments.handleWebhook(request.rawBody, signature, timestamp);
  }

  @Get(':orderId/status')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'private, no-store')
  orderStatus(
    @Req() request: AuthenticatedRequest,
    @Param('orderId') orderId: string,
  ) {
    return this.payments.orderStatus(request.userId, orderId);
  }
}
