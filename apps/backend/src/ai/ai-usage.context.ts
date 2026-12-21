import { AsyncLocalStorage } from 'node:async_hooks';
import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';

/**
 * Week 5 (21 Dec 2026): who the current request belongs to, for the
 * per-user daily AI cost cap.
 *
 * AiUsageInterceptor (registered globally in app.factory.ts) runs each
 * handler inside a store holding the user SessionGuard verified. The metered model
 * client reads it, so the ~11 AI call sites need no extra argument.
 * Work outside a request (the companion cron job) has no user in the
 * store and is not capped by user.
 */
export interface AiUsageStore {
  userId?: string;
}

export const aiUsageContext = new AsyncLocalStorage<AiUsageStore>();

/** The signed-in user of the current request, if any. */
export function currentAiUser(): string | undefined {
  return aiUsageContext.getStore()?.userId;
}

/**
 * Runs each request handler inside a store holding the signed-in user.
 * An interceptor (not Express middleware) on purpose: it runs after the
 * body parser and SessionGuard, and the handler starts inside run(), so
 * every await in it keeps the store. Middleware would start the store
 * before the body parser, whose stream events can run outside it.
 */
@Injectable()
export class AiUsageInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<{ userId?: unknown } | undefined>();
    const userId =
      typeof request?.userId === 'string' ? request.userId : undefined;
    return new Observable((subscriber) =>
      aiUsageContext.run({ userId }, () => next.handle().subscribe(subscriber)),
    );
  }
}
