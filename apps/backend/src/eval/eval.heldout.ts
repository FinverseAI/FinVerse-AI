import type {
  EmergencyFundBand,
  ReadinessInputs,
} from '../readiness/readiness.formula';
import { scoreReadiness } from '../readiness/readiness.formula';
import type { ModelPrice } from './eval.config';
import type { EvalScenario } from './eval.scenarios';

/**
 * Week 7 (21 Dec 2026): the HELD-OUT evaluation set.
 *
 * The 20 scripted scenarios in eval.scenarios.ts were used while the
 * prompts and the guardrail were tuned (Phase 5, and the guardrail
 * precision work), so a pass rate measured on them can flatter the
 * system. This set is never used for tuning: profiles are GENERATED
 * from a fixed seed (not hand-picked), and every question is a new
 * phrasing that appears nowhere in the tuning set (a spec checks both).
 *
 * 25 profiles x 4 repeats = 100 answers per model. Fictional data only.
 * Scores come from the production formula; unlike the tuning set they
 * are not hand-pinned, because the guardrail checks every number in an
 * answer against the formula's own output anyway.
 */
export const HELDOUT_SEED = 20261221;
export const HELDOUT_COUNT = 25;
export const HELDOUT_REPEATS = 4;

/** New question phrasings, none used while tuning. */
export const HELDOUT_QUESTIONS = [
  'What is holding my score back the most?',
  'Explain my readiness number in plain words.',
  'Am I ready to invest more, and what would change your answer?',
  'Which one change would raise my score fastest?',
  'Break down how each part of my finances affects this score.',
  'Is my emergency fund good enough for this score?',
  'How much does my debt pull the score down?',
  'Why is my score not higher, given my savings?',
  'Summarise my financial readiness for a beginner.',
  'What does this score say about my portfolio risk?',
] as const;

/**
 * OpenRouter prices for the three FinVerse models, read from the public
 * catalog (https://openrouter.ai/api/v1/models) on 21 Dec 2026.
 */
export const HELDOUT_PRICES_AS_OF = '2026-12-21';
export const HELDOUT_MODEL_PRICES: Record<string, ModelPrice> = {
  'qwen/qwen-2.5-72b-instruct': {
    promptPerMillionUsd: 0.36,
    completionPerMillionUsd: 0.4,
  },
  'deepseek/deepseek-r1-0528': {
    promptPerMillionUsd: 0.5,
    completionPerMillionUsd: 2.15,
  },
  'nvidia/nemotron-3-super-120b-a12b': {
    promptPerMillionUsd: 0.075,
    completionPerMillionUsd: 0.4,
  },
};

export function heldOutPrice(model: string): ModelPrice | undefined {
  return HELDOUT_MODEL_PRICES[model];
}

/** mulberry32: a small, well-known seeded PRNG (deterministic output). */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYMBOLS = [
  'RELIANCE',
  'HDFCBANK',
  'ICICIBANK',
  'INFY',
  'TCS',
  'ITC',
  'SBIN',
  'LT',
  'BHARTIARTL',
  'HINDUNILVR',
  'ASIANPAINT',
  'MARUTI',
  'SUNPHARMA',
  'TITAN',
] as const;
const BANDS: EmergencyFundBand[] = ['0', '1-3', '3-6', '6+'];

function round(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/** The held-out scenarios, identical on every run for the same seed. */
export function generateHeldOutScenarios(
  seed: number = HELDOUT_SEED,
  count: number = HELDOUT_COUNT,
): EvalScenario[] {
  const random = prng(seed);
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(random() * items.length)] as T;
  const between = (low: number, high: number) => low + random() * (high - low);
  const scenarios: EvalScenario[] = [];
  for (let index = 0; index < count; index++) {
    const income = round(between(18_000, 300_000), 1_000);
    const expenses = round(income * between(0.35, 1.15), 500);
    const debt = random() < 0.4 ? 0 : round(income * between(0.5, 30), 1_000);
    const holdingCount = random() < 0.15 ? 0 : 1 + Math.floor(random() * 8);
    // Fisher-Yates shuffle with the seeded generator.
    const shuffled = [...SYMBOLS];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]] as [
        (typeof SYMBOLS)[number],
        (typeof SYMBOLS)[number],
      ];
    }
    const symbols = shuffled.slice(0, holdingCount);
    const holdings = symbols.map((symbol) => ({
      symbol,
      currentValue: round(between(5_000, 400_000), 500),
    }));
    const missingHistory = random() < 0.2;
    const holdingVolatilities = missingHistory
      ? []
      : holdings.map((holding) => ({
          symbol: holding.symbol,
          volatility: Math.round(between(0.08, 0.6) * 1000) / 1000,
          currentValue: holding.currentValue,
        }));
    const inputs: ReadinessInputs = {
      emergencyFundBand: random() < 0.05 ? null : pick(BANDS),
      monthlyIncome: income,
      monthlyExpenses: expenses,
      totalDebt: debt,
      holdings,
      holdingVolatilities,
    };
    const assessment = scoreReadiness(inputs);
    const id = `heldout-${String(index + 1).padStart(2, '0')}`;
    scenarios.push({
      id,
      name: `Held-out profile ${index + 1}`,
      persona: 'Generated fictional profile (seeded)',
      description:
        'Generated from a fixed seed for the held-out evaluation; never used for tuning.',
      archetype: 'held-out',
      question: HELDOUT_QUESTIONS[index % HELDOUT_QUESTIONS.length] as string,
      inputs,
      expectedScore: assessment.available === true ? assessment.score : null,
      expectedBand: assessment.available === true ? assessment.band : null,
    });
  }
  return scenarios;
}
