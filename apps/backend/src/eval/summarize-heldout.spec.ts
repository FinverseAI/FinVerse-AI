import type { EvalReport, EvalRun } from './eval.runner';
import { renderSummary, summarizeReport } from './summarize-heldout';

function run(status: EvalRun['status'], latencyMs: number): EvalRun {
  return {
    repeat: 1,
    status,
    latencyMs,
    usage: null,
    costUsd: null,
    answer: null,
    verification: null,
    conclusions: null,
    error: null,
  };
}

function report(runs: EvalRun[], passed: number, total: number): EvalReport {
  return {
    models: {
      primary: 'qwen/qwen-2.5-72b-instruct',
      reasoning: 'nvidia/nemotron-3-super-120b-a12b',
      embeddings: 'x',
    },
    scenarios: [{ llm: { runs } }],
    grounding: {
      llm: {
        answersPassed: passed,
        answersTotal: total,
        answerRate: total === 0 ? null : passed / total,
        checksPassed: 990,
        checksTotal: 1000,
        checkRate: 0.99,
        refused: 0,
        refusalRate: 0,
      },
    },
    consistency: { llm: 0.95 },
    totalCostUsd: { llm: 0.0612 },
  } as unknown as EvalReport;
}

describe('held-out summary (week 7)', () => {
  it('counts errors, takes the median latency, and checks the targets', () => {
    const runs = [
      run('ok', 3000),
      run('ok', 1000),
      run('ok', 2000),
      run('provider-error', 0),
      run('parse-error', 500),
    ];
    const row = summarizeReport(report(runs, 92, 100));
    expect(row).toMatchObject({
      model: 'nvidia/nemotron-3-super-120b-a12b',
      calls: 5,
      answers: 100,
      passed: 92,
      wrongClaims: 10,
      providerErrors: 1,
      parseErrors: 1,
      medianLatencyMs: 2000,
      meetsTarget: true,
    });
  });

  it('misses the target below 100 answers or below 90%', () => {
    expect(summarizeReport(report([], 95, 99)).meetsTarget).toBe(false);
    expect(summarizeReport(report([], 89, 100)).meetsTarget).toBe(false);
  });

  it('renders one row per model with the pass rate', () => {
    const markdown = renderSummary(
      [summarizeReport(report([run('ok', 1500)], 92, 100))],
      '2026-12-21T00:00:00Z',
    );
    expect(markdown).toContain(
      '| nvidia/nemotron-3-super-120b-a12b | 1 | 100 | 92 | 92.0% | 10 of 1000 |',
    );
    expect(markdown).toContain('| $0.0612 | yes |');
  });
});
