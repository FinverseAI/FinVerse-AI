import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reverifyStored, type StoredScenario } from './eval.reverify';

/**
 * Re-verify the stored live-run answers with the current guardrail.
 * Usage (from apps/backend, after `nest build`):
 *   node dist/eval/reverify-stored.js
 * Reads eval/results/eval-results.json (never modified) and writes
 * eval/results/reverify-results.json + .md. No API key, no model calls.
 */
const resultsDir = join('eval', 'results');
const stored = JSON.parse(
  readFileSync(join(resultsDir, 'eval-results.json'), 'utf8'),
) as { generatedAt: string; models: unknown; scenarios: StoredScenario[] };

const report = reverifyStored(stored.scenarios);
const pct = (n: number, d: number) =>
  d > 0 ? `${((n / d) * 100).toFixed(1)}%` : 'n/a';

writeFileSync(
  join(resultsDir, 'reverify-results.json'),
  JSON.stringify(
    {
      source: 'eval-results.json',
      sourceGeneratedAt: stored.generatedAt,
      models: stored.models,
      ...report,
    },
    null,
    2,
  ) + '\n',
);

const lines = [
  '# Stored answers re-verified with the current guardrail',
  '',
  `Source: \`eval-results.json\` (live run, generated ${stored.generatedAt}). The model's answers are unchanged; only the verifier was re-run.`,
  '',
  '| | Answers passing | Checks passing |',
  '| --- | --- | --- |',
  `| Before (stored verdicts) | ${pct(report.before.answersPassed, report.before.answersTotal)} (${report.before.answersPassed}/${report.before.answersTotal}) | see eval-results.md |`,
  `| After (current guardrail) | ${pct(report.after.answersPassed, report.after.answersTotal)} (${report.after.answersPassed}/${report.after.answersTotal}) | ${pct(report.after.checksPassed, report.after.checksTotal)} (${report.after.checksPassed}/${report.after.checksTotal}) |`,
  '',
  '## Sensitivity on the same real answers',
  '',
  '| Corruption | Tested | Caught |',
  '| --- | --- | --- |',
  `| Score raised by 7 | ${report.scoreCorruption.tested} | ${report.scoreCorruption.caught} (${pct(report.scoreCorruption.caught, report.scoreCorruption.tested)}) |`,
  `| First cited true/false flipped | ${report.flagFlip.tested} | ${report.flagFlip.caught} (${pct(report.flagFlip.caught, report.flagFlip.tested)}) |`,
  '',
  '## Per scenario',
  '',
  '| Scenario | Runs | Passed before | Passed after |',
  '| --- | --- | --- | --- |',
  ...report.scenarios.map(
    (row) =>
      `| ${row.scenarioId} | ${row.runs} | ${row.passedBefore} | ${row.passedAfter} |`,
  ),
  '',
];
writeFileSync(join(resultsDir, 'reverify-results.md'), lines.join('\n'));
console.log(lines.slice(4, 15).join('\n'));
