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
import { AiService } from './ai.service';

@Controller('api/ai')
@UseGuards(SessionGuard)
export class AiController {
  constructor(private readonly ai: AiService) {}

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
   * Streaming chat (item 71): the same verified answer as POST /chat,
   * delivered as SSE `chunk` events followed by a `done` event carrying
   * the citations. The model answer is computed once (the provider has
   * no token stream in this codebase), so the stream replays the
   * verified text in slices — the content is identical to the polling
   * response, and the frontend falls back to polling when EventSource
   * is unavailable or the stream errors.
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
      this.ai
        .chat(request.userId, { message: query.trim() })
        .then((response) => {
          const text = response.answer ?? response.fallbackReason ?? '';
          const size = 120;
          for (let i = 0; i < text.length; i += size) {
            subscriber.next({
              data: {
                type: 'chunk',
                text: text.slice(i, i + size),
              },
            } as MessageEvent);
          }
          subscriber.next({
            data: {
              type: 'done',
              citations: response.citations ?? [],
              fallback: response.fallback,
              fallbackReason: response.fallbackReason,
              verification: response.verification,
            },
          } as MessageEvent);
          subscriber.complete();
        })
        .catch((error: unknown) => {
          subscriber.next({
            data: {
              type: 'error',
              message:
                error instanceof Error
                  ? error.message
                  : 'The AI service is unavailable right now.',
            },
          } as MessageEvent);
          subscriber.complete();
        });
    });
  }

  @Post('explain-stock')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  explainStock(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.ai.explainStock(request.userId, body);
  }

  @Post('explain-news')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  explainNews(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.ai.explainNews(request.userId, body);
  }

  @Post('explain-readiness')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  explainReadiness(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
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
