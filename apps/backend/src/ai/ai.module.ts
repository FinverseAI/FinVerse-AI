import { PrismaService } from '../prisma/prisma.service';
import { AiBudget, readAiBudgetCaps } from './ai.budget';
import { MeteredLlmClient } from './ai.metered-client';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SessionGuard } from '../auth/session.guard';
import { ActivityModule } from '../activity/activity.module';
import { MarketModule } from '../market/market.module';
import { PaymentsModule } from '../payments/payments.module';
import { ProfileModule } from '../profile/profile.module';
import { RagModule } from '../rag/rag.module';
import { ReadinessModule } from '../readiness/readiness.module';
import { resolveAiConfig } from './ai.config';
import {
  CompanionController,
  CompanionCronController,
} from '../companion/companion.controller';
import { CompanionService } from '../companion/companion.service';
import { AiController } from './ai.controller';
import { FallbackLlmClient } from './ai.fallback';
import { GuardrailCheckRepository } from './ai.guardrail.repository';
import { GuardrailService } from './ai.guardrail.service';
import {
  LLM_CLIENT,
  OpenAiCompatibleClient,
  type LlmClient,
} from './ai.provider';
import { AiService } from './ai.service';
import { AiTools } from './ai.tools';

/**
 * Build the LLM client from the resolved config. The `X-Title` header
 * is OpenRouter-specific, so it is passed only for the openrouter
 * provider; the Meta client sends no title header. Exported so the
 * provider-selection wiring is unit-testable without booting Nest.
 * With a fallback model configured, the client is wrapped so a fast
 * failure is retried once on that model (see ai.fallback.ts).
 */
export function createLlmClient(config: ConfigService): LlmClient {
  const resolved = resolveAiConfig((key) => config.get<string>(key));
  const client = new OpenAiCompatibleClient(
    resolved.apiKey,
    resolved.baseUrl,
    resolved.provider === 'openrouter' ? { title: 'FinVerse AI' } : {},
  );
  return resolved.fallbackModel
    ? new FallbackLlmClient(client, resolved.fallbackModel)
    : client;
}

@Module({
  imports: [
    ActivityModule,
    MarketModule,
    PaymentsModule,
    ProfileModule,
    RagModule,
    ReadinessModule,
  ],
  // The companion lives here because it reuses the AI service, tools,
  // guardrail and model client directly.
  controllers: [AiController, CompanionController, CompanionCronController],
  providers: [
    AiService,
    AiTools,
    CompanionService,
    GuardrailService,
    GuardrailCheckRepository,
    SessionGuard,
    {
      provide: LLM_CLIENT,
      // Week 5: every model call goes through the per-user daily cap.
      useFactory: (config: ConfigService, prisma: PrismaService) =>
        new MeteredLlmClient(
          createLlmClient(config),
          new AiBudget(
            prisma,
            readAiBudgetCaps((key) => config.get<string>(key)),
          ),
        ),
      inject: [ConfigService, PrismaService],
    },
  ],
})
export class AiModule {}
