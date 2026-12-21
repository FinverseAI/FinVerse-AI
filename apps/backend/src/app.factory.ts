import { AiUsageInterceptor } from './ai/ai-usage.context';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from './app.module';
import { requestIdMiddleware } from './request-id.middleware';

/**
 * Create the Nest application without starting an HTTP listener.
 * main.ts uses this and then calls app.listen() for a long-lived server.
 * The Netlify Function entry (netlify/functions/api.ts) uses this and hands
 * the underlying Express instance to serverless-http instead.
 */
export async function createApp(): Promise<INestApplication> {
  // `rawBody: true` makes Nest/Express capture the raw request body on
  // every request as `req.rawBody` while still parsing JSON normally.
  // The Cashfree webhook signature is an HMAC over the timestamp + the
  // RAW body, so the webhook route cannot verify it from re-serialised
  // JSON — without this option every webhook would fail verification.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const config = app.get(ConfigService);

  app.enableCors({
    origin: config.getOrThrow<string>('BETTER_AUTH_URL'),
    credentials: true,
  });

  app.use(requestIdMiddleware);
  // Week 5: whose daily AI budget each request uses (the cost cap).
  app.useGlobalInterceptors(new AiUsageInterceptor());
  app.enableShutdownHooks();
  Logger.log('FinVerse backend app created', 'Bootstrap');
  return app;
}
