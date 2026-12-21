import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EvalReport } from './eval.runner';

/**
 * Week 7: one table comparing the models on the held-out set, built from
 * each model's eval-results.json. Plan targets: at least 100 answers per
 * model, guardrail pass rate of at least 90%.
 */
export interface HeldOutRow {
  model: string;
  calls: number;
  answers: number;
  passed: number;
  passRate: number | null;
  wrongClaims: number;
  checks: number;
  providerErrors: number;
  parseErrors: number;
  refused: number;
  consistency: number | null;
  medianLatencyMs: number | null;
  costUsd: number | null;
  meetsTarget: boolean;
}

export const HELDOUT_TARGET_ANSWERS = 100;
export const HELDOUT_TARGET_PASS_RATE = 0.9;

export function summarizeReport(report: EvalReport): HeldOutRow {
  const runs = report.scenarios.flatMap((s) => s.llm.runs);
  const grounding = report.grounding.llm;
  const latencies = runs
    .filter((r) => r.status === 'ok')
    .map((r) => r.latencyMs)
    .sort((a, b) => a - b);
  const median =
    latencies.length === 0
      ? null
      : (latencies[Math.floor((latencies.length - 1) / 2)] as number);
  const answers = grounding?.answersTotal ?? 0;
  const passRate = grounding?.answerRate ?? null;
  return {
    model: report.models.reasoning,
    calls: runs.length,
    answers,
    passed: grounding?.answersPassed ?? 0,
    passRate,
    wrongClaims: grounding ? grounding.checksTotal - grounding.checksPassed : 0,
    checks: grounding?.checksTotal ?? 0,
    providerErrors: runs.filter((r) => r.status === 'provider-error').length,
    parseErrors: runs.filter((r) => r.status === 'parse-error').length,
    refused: runs.filter((r) => r.status === 'refused').length,
    consistency: report.consistency.llm,
    medianLatencyMs: median === null ? null : Math.round(median),
    costUsd: report.totalCostUsd.llm,
    meetsTarget:
      answers >= HELDOUT_TARGET_ANSWERS &&
      passRate !== null &&
      passRate >= HELDOUT_TARGET_PASS_RATE,
  };
}

function pct(value: number | null): string {
  return value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`;
}

function seconds(ms: number | null): string {
  return ms === null ? 'n/a' : `${(ms / 1000).toFixed(1)} s`;
}

function usd(value: number | null): string {
  return value === null ? 'n/a' : `$${value.toFixed(4)}`;
}

export function renderSummary(rows: HeldOutRow[], generatedAt: string): string {
  const header =
    '| Model | Calls | Verified answers | Passed guardrail | Pass rate | Failed number checks | Provider errors | Unparseable | Consistency | Median latency | Cost (USD) | Meets target |';
  const lines = [
    '# FinVerse AI — held-out evaluation summary',
    '',
    `Generated: ${generatedAt}. Set: 25 seeded profiles never used for tuning, 4 repeats each (apps/backend/src/eval/eval.heldout.ts).`,
    `Targets (plan, week 7): at least ${HELDOUT_TARGET_ANSWERS} verified answers per model and a guardrail pass rate of at least ${HELDOUT_TARGET_PASS_RATE * 100}%.`,
    '',
    header,
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((r) =>
      [
        '',
        r.model,
        r.calls,
        r.answers,
        r.passed,
        pct(r.passRate),
        `${r.wrongClaims} of ${r.checks}`,
        r.providerErrors,
        r.parseErrors,
        pct(r.consistency),
        seconds(r.medianLatencyMs),
        usd(r.costUsd),
        r.meetsTarget ? 'yes' : 'no',
        '',
      ]
        .join(' | ')
        .trim(),
    ),
    '',
    'A failed answer is one where the guardrail found at least one number or claim that does not match the computed score. In production such an answer is never shown: FinVerse falls back to the checked template, so users see no wrong numbers either way. The pass rate measures how often the model gets it right on its own.',
    '',
  ];
  return lines.join('\n');
}

/** CLI: node dist/eval/summarize-heldout.js <dir with one folder per model> */
function main(): void {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: summarize-heldout.js <results dir>');
    process.exit(2);
  }
  const rows: HeldOutRow[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const report = JSON.parse(
        readFileSync(join(dir, entry.name, 'eval-results.json'), 'utf8'),
      ) as EvalReport;
      rows.push(summarizeReport(report));
    } catch {
      console.error(`skipped ${entry.name}: no readable eval-results.json`);
    }
  }
  rows.sort((a, b) => a.model.localeCompare(b.model));
  const markdown = renderSummary(rows, new Date().toISOString());
  writeFileSync(join(dir, 'summary.md'), markdown);
  console.log(markdown);
}

if (require.main === module) main();
