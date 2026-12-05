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
import { AiController } from './ai.controller';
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
 */
export function createLlmClient(config: ConfigService): LlmClient {
  const resolved = resolveAiConfig((key) => config.get<string>(key));
  return new OpenAiCompatibleClient(
    resolved.apiKey,
    resolved.baseUrl,
    resolved.provider === 'openrouter' ? { title: 'FinVerse AI' } : {},
  );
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
  controllers: [AiController],
  providers: [
    AiService,
    AiTools,
    GuardrailService,
    GuardrailCheckRepository,
    SessionGuard,
    {
      provide: LLM_CLIENT,
      useFactory: (config: ConfigService) => createLlmClient(config),
      inject: [ConfigService],
    },
  ],
})
export class AiModule {}
