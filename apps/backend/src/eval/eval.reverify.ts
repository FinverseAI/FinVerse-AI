import {
  buildReadinessGuardrailContext,
  verifyAnswer,
} from '../ai/ai.guardrail';
import type { AiAnswer } from '../ai/ai.validation';
import type { ReadinessAssessment } from '../readiness/readiness.formula';
import { corruptAnswer } from './eval.mock-provider';
import { summarizeGrounding, type GroundingSummary } from './eval.metrics';

/**
 * Re-verification of STORED model answers (Dec 2026).
 *
 * The guardrail changed after the live runs (boolean/null/empty-list
 * fields are now checked by key; "Rs" needs a word boundary). The
 * model's answers did not change, so the fair before/after comparison
 * re-runs ONLY the verifier over the exact answers the model gave —
 * no new model calls, no new randomness. Two sensitivity checks run
 * on the same real answers, so a looser guardrail cannot hide here:
 *
 * - score +7: the stored answer with its score raised (corruptAnswer,
 *   the mock's own corruption) — must fail.
 * - flag flip: a cited boolean inverted (stale false → true, etc.) —
 *   must fail now that flags are checked.
 */

export interface StoredRun {
  status: string;
  answer: AiAnswer | null;
  verification: { passed: boolean } | null;
}

export interface StoredScenario {
  scenarioId: string;
  assessment: ReadinessAssessment;
  llm: { runs: StoredRun[] | null } | null;
}

export interface ReverifyScenarioRow {
  scenarioId: string;
  runs: number;
  passedBefore: number;
  passedAfter: number;
}

export interface SensitivityResult {
  /** Corrupted answers produced (answers with nothing to corrupt are skipped). */
  tested: number;
  caught: number;
}

export interface ReverifyReport {
  scenarios: ReverifyScenarioRow[];
  before: { answersPassed: number; answersTotal: number };
  after: GroundingSummary;
  scoreCorruption: SensitivityResult;
  flagFlip: SensitivityResult;
}

/** Invert the first cited boolean; null when the answer cites none. */
export function flipFirstFlag(answer: AiAnswer): AiAnswer | null {
  for (let index = 0; index < answer.claims.length; index++) {
    const claim = answer.claims[index];
    const key = Object.keys(claim.source.values).find(
      (entry) => typeof claim.source.values[entry] === 'boolean',
    );
    if (!key) continue;
    const claims = answer.claims.map((entry, at) =>
      at === index
        ? {
            ...entry,
            source: {
              tool: entry.source.tool,
              values: {
                ...entry.source.values,
                [key]: !entry.source.values[key],
              },
            },
          }
        : entry,
    );
    return { ...answer, claims };
  }
  return null;
}

export function reverifyStored(scenarios: StoredScenario[]): ReverifyReport {
  const rows: ReverifyScenarioRow[] = [];
  const after: Parameters<typeof summarizeGrounding>[0] = [];
  let beforePassed = 0;
  let beforeTotal = 0;
  const scoreCorruption: SensitivityResult = { tested: 0, caught: 0 };
  const flagFlip: SensitivityResult = { tested: 0, caught: 0 };

  for (const scenario of scenarios) {
    const runs = (scenario.llm?.runs ?? []).filter(
      (run) => run.status === 'ok' && run.answer && run.verification,
    );
    if (runs.length === 0) continue;
    const context = buildReadinessGuardrailContext(
      'reverify',
      'eval',
      scenario.assessment,
    );
    let passedBefore = 0;
    let passedAfter = 0;
    for (const run of runs) {
      const answer = run.answer as AiAnswer;
      if (run.verification?.passed) passedBefore += 1;
      const result = verifyAnswer(answer, context);
      after.push({ ...result, refused: answer.refused });
      if (result.passed) passedAfter += 1;

      const corrupted = corruptAnswer(answer);
      if (corrupted !== answer) {
        scoreCorruption.tested += 1;
        if (!verifyAnswer(corrupted, context).passed)
          scoreCorruption.caught += 1;
      }
      const flipped = flipFirstFlag(answer);
      if (flipped) {
        flagFlip.tested += 1;
        if (!verifyAnswer(flipped, context).passed) flagFlip.caught += 1;
      }
    }
    beforePassed += passedBefore;
    beforeTotal += runs.length;
    rows.push({
      scenarioId: scenario.scenarioId,
      runs: runs.length,
      passedBefore,
      passedAfter,
    });
  }
  return {
    scenarios: rows,
    before: { answersPassed: beforePassed, answersTotal: beforeTotal },
    after: summarizeGrounding(after),
    scoreCorruption,
    flagFlip,
  };
}
