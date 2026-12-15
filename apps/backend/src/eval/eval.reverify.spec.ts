import type { AiAnswer } from '../ai/ai.validation';
import type { ReadinessAssessment } from '../readiness/readiness.formula';
import { flipFirstFlag, reverifyStored } from './eval.reverify';

const ASSESSMENT = {
  available: true,
  score: 82,
  band: 'Ready',
  scale: 100,
  maxScore: 100,
  factors: [],
  suggestions: [],
  context: {},
  stale: false,
  asOf: null,
} as unknown as ReadinessAssessment;

function answerWith(
  values: Record<string, string | number | boolean | null>,
  text: string,
): AiAnswer {
  return {
    answer: text,
    claims: [{ text, source: { tool: 'getReadinessScore', values } }],
    refused: false,
    refusalReason: null,
  };
}

describe('flipFirstFlag', () => {
  it('inverts the first cited boolean and leaves the original untouched', () => {
    const original = answerWith(
      { score: 82, stale: false },
      'Score 82, not stale.',
    );
    const flipped = flipFirstFlag(original);
    expect(flipped?.claims[0].source.values.stale).toBe(true);
    expect(original.claims[0].source.values.stale).toBe(false);
  });

  it('returns null when nothing boolean is cited', () => {
    expect(flipFirstFlag(answerWith({ score: 82 }, 'Score 82.'))).toBeNull();
  });
});

describe('reverifyStored', () => {
  it('re-checks stored answers and runs both corruptions on them', () => {
    const report = reverifyStored([
      {
        scenarioId: 's1',
        assessment: ASSESSMENT,
        llm: {
          runs: [
            {
              status: 'ok',
              // Stored as failing (old guardrail); passes now.
              verification: { passed: false },
              answer: answerWith(
                { score: 82, stale: false },
                'Your score is 82 and the assessment is not stale.',
              ),
            },
            { status: 'provider-error', answer: null, verification: null },
          ],
        },
      },
    ]);
    expect(report.before).toEqual({ answersPassed: 0, answersTotal: 1 });
    expect(report.after.answersPassed).toBe(1);
    expect(report.scoreCorruption).toEqual({ tested: 1, caught: 1 });
    expect(report.flagFlip).toEqual({ tested: 1, caught: 1 });
    expect(report.scenarios).toEqual([
      { scenarioId: 's1', runs: 1, passedBefore: 0, passedAfter: 1 },
    ]);
  });
});
