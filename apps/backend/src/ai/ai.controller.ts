import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  MessageEvent,
  Post,
  Query,
  Req,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { SessionGuard } from '../auth/session.guard';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { PaymentsService } from '../payments/payments.service';
import { AiService } from './ai.service';

@Controller('api/ai')
@UseGuards(SessionGuard)
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly payments: PaymentsService,
  ) {}

  @Get('status')
  @Header('Cache-Control', 'private, no-store')
  status() {
    return this.ai.status();
  }

  @Post('chat')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  chat(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.ai.chat(request.userId, body);
  }

  /**
   * True SSE streaming for AI chat (item 19): the backend streams the
   * model's tokens from the provider (`stream: true`) and emits them
   * as SSE `chunk` events — but only AFTER the accumulated answer has
   * passed the guardrail (see AiService.chatStream). A `chunk` event
   * therefore always carries verified text (`source: "model"`) or a
   * code-built template sent as one honest block (`source:
   * "template"`); a raw-metrics fallback emits no chunk at all. The
   * `done` event carries the full response — citations, fallback
   * state, verification, metrics and model — so the UI renders
   * evidence exactly as it does for POST. The frontend falls back to
   * POST when EventSource is unavailable or the stream errors.
   */
  @Sse('chat/stream')
  chatStream(
    @Req() request: AuthenticatedRequest,
    @Query('q') query: string,
  ): Observable<MessageEvent> {
    if (typeof query !== 'string' || !query.trim()) {
      throw new BadRequestException('Ask a question first.');
    }
    return new Observable<MessageEvent>((subscriber) => {
      const stream = this.ai.chatStream(request.userId, {
        message: query.trim(),
      });
      let cancelled = false;
      subscriber.add(() => {
        cancelled = true;
        void stream.return(undefined);
      });
      void (async () => {
        try {
          for await (const event of stream) {
            if (cancelled) break;
            if (event.type === 'chunk') {
              subscriber.next({
                data: {
                  type: 'chunk',
                  text: event.text,
                  source: event.source,
                },
              } as MessageEvent);
            } else if (event.type === 'done') {
              const response = event.response;
              subscriber.next({
                data: {
                  type: 'done',
                  citations: response.citations ?? [],
                  fallback: response.fallback,
                  fallbackReason: response.fallbackReason,
                  verification: response.verification,
                  metrics: response.metrics ?? null,
                  model: response.model ?? null,
                },
              } as MessageEvent);
              subscriber.complete();
              return;
            } else {
              subscriber.next({
                data: { type: 'error', message: event.message },
              } as MessageEvent);
              subscriber.complete();
              return;
            }
          }
          subscriber.complete();
        } catch (error: unknown) {
          if (!cancelled) {
            subscriber.next({
              data: {
                type: 'error',
                message:
                  error instanceof Error
                    ? error.message
                    : 'The AI service is unavailable right now.',
              },
            } as MessageEvent);
          }
          subscriber.complete();
        }
      })();
    });
  }

  /**
   * Phase B (Cashfree Pro): the explain endpoints are the Pro
   * feature — when a Pro plan is configured, only subscribers get
   * them (402 PRO_REQUIRED). Until a plan is configured the gate
   * never fires and AI behaves exactly as before.
   */
  @Post('explain-stock')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async explainStock(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    await this.payments.requireProIfConfigured(request.userId);
    return this.ai.explainStock(request.userId, body);
  }

  @Post('explain-news')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async explainNews(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    await this.payments.requireProIfConfigured(request.userId);
    return this.ai.explainNews(request.userId, body);
  }

  @Post('explain-readiness')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async explainReadiness(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    await this.payments.requireProIfConfigured(request.userId);
    return this.ai.explainReadiness(request.userId, body);
  }

  @Post('screen')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  screen(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.ai.screenByQuery(request.userId, body);
  }

  @Post('extract-expense')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  extractExpense(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.ai.extractExpense(request.userId, body);
  }
}
