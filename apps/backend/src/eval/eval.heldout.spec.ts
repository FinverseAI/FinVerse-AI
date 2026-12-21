import { scoreReadiness } from '../readiness/readiness.formula';
import {
  generateHeldOutScenarios,
  HELDOUT_COUNT,
  HELDOUT_QUESTIONS,
  HELDOUT_REPEATS,
  heldOutPrice,
} from './eval.heldout';
import { EVAL_SCENARIOS } from './eval.scenarios';

describe('held-out evaluation set (week 7)', () => {
  const scenarios = generateHeldOutScenarios();

  it('is deterministic for the same seed and different for another', () => {
    expect(generateHeldOutScenarios()).toEqual(scenarios);
    expect(generateHeldOutScenarios(1)).not.toEqual(scenarios);
  });

  it('gives at least 100 answers per model', () => {
    expect(scenarios).toHaveLength(HELDOUT_COUNT);
    const measurable = scenarios.filter(
      (s) => scoreReadiness(s.inputs).available === true,
    );
    expect(measurable.length * HELDOUT_REPEATS).toBeGreaterThanOrEqual(100);
  });

  it('never reuses a tuning question or a tuning profile', () => {
    const tuningQuestions = new Set(EVAL_SCENARIOS.map((s) => s.question));
    for (const question of HELDOUT_QUESTIONS)
      expect(tuningQuestions.has(question)).toBe(false);
    const tuningInputs = new Set(
      EVAL_SCENARIOS.map((s) => JSON.stringify(s.inputs)),
    );
    for (const s of scenarios)
      expect(tuningInputs.has(JSON.stringify(s.inputs))).toBe(false);
  });

  it('covers every readiness band and both missing-data cases', () => {
    const bands = new Set(scenarios.map((s) => s.expectedBand));
    expect(bands).toEqual(new Set(['Not ready', 'Building', 'Ready']));
    expect(scenarios.some((s) => s.inputs.holdings.length === 0)).toBe(true);
    expect(
      scenarios.some(
        (s) =>
          s.inputs.holdings.length > 0 &&
          s.inputs.holdingVolatilities.length === 0,
      ),
    ).toBe(true);
  });

  it('prices all three FinVerse models', () => {
    for (const model of [
      'qwen/qwen-2.5-72b-instruct',
      'deepseek/deepseek-r1-0528',
      'nvidia/nemotron-3-super-120b-a12b',
    ])
      expect(heldOutPrice(model)).toBeDefined();
    expect(heldOutPrice('unknown/model')).toBeUndefined();
  });
});
