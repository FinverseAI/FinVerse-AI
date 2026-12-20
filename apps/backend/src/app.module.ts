import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';

import { AppController } from './app.controller';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
import { PrivacyModule } from './privacy/privacy.module';
import { ActivityModule } from './activity/activity.module';
import { MarketModule } from './market/market.module';
import { AiModule } from './ai/ai.module';
import { validateEnvironment } from './config/environment';
import { RagModule } from './rag/rag.module';
import { ReadinessModule } from './readiness/readiness.module';
import { FilingsModule } from './filings/filings.module';
import { PaymentsModule } from './payments/payments.module';
import { AppSyncModule } from './app-sync/app-sync.module';

@Module({
  imports: [
    // Week 1: reports unexpected (5xx) errors when SENTRY_DSN is set.
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    PrismaModule,
    ProfileModule,
    PrivacyModule,
    ActivityModule,
    MarketModule,
    FilingsModule,
    RagModule,
    ReadinessModule,
    AiModule,
    PaymentsModule,
    AppSyncModule,
  ],
  controllers: [AppController],
  // Extends Nest's default filter: same responses, but crashes are reported.
  providers: [{ provide: APP_FILTER, useClass: SentryGlobalFilter }],
})
export class AppModule {}
