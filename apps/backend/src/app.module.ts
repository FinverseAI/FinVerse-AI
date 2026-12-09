import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AppController } from './app.controller';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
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
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    PrismaModule,
    ProfileModule,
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
})
export class AppModule {}
