import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  META_API_KEY_ENV,
  OPENROUTER_API_KEY_ENV,
  resolveAiConfig,
} from '../ai/ai.config';
import { OpenAiCompatibleClient } from '../ai/ai.provider';
import { EVAL_RATING_PACK_SEED } from './eval.config';
import {
  generateHeldOutScenarios,
  HELDOUT_COUNT,
  HELDOUT_PRICES_AS_OF,
  HELDOUT_REPEATS,
  HELDOUT_SEED,
  heldOutPrice,
} from './eval.heldout';
import { buildRatingPack, writeRatingPack } from './eval.rating-pack';
import { renderReportMarkdown, runEval } from './eval.runner';
import type { MockMode } from './eval.mock-provider';

/**
 * The Phase 5 eval CLI.
 *
 * Usage (from apps/backend, after `nest build`):
 *   node dist/eval/run-eval.js [--repeats N] [--mock correct|corrupt|both|off]
 *                              [--scenarios id1,id2] [--out DIR] [--pack DIR]
 *
 * Without the configured provider's API key (OPENROUTER_API_KEY, or
 * META_API_KEY when LLM_PROVIDER=meta) the run still completes: the
 * baseline is fully measured, the mock path exercises the mechanics,
 * and every live-LLM metric is reported as pending key. The key is
 * read from the environment only and is never printed, logged, or
 * written to any output file.
 *
 * Outputs: eval-results.json + eval-results.md in --out (default
 * eval/results), and the blind rating pack in --pack (default
 * eval/rating-pack).
 */

interface CliOptions {
  repeats?: number;
  mock?: MockMode[];
  scenarioIds?: string[];
  /** Week 7: tuning (the 20 scripted scenarios) or heldout. */
  set?: 'tuning' | 'heldout';
  outDir: string;
  packDir: string;
}

function usage(): string {
  return [
    'Usage: node dist/eval/run-eval.js [options]',
    '',
    '  --repeats N            Self-consistency repeats per scenario (default 5)',
    '  --mock MODE            Mock modes to run: correct, corrupt, both, off',
    '                         (default: both without a key, off with a key)',
    '  --scenarios id1,id2    Run only these scenario ids (default: all 20)',
    '  --set tuning|heldout   Scenario set (default: tuning). heldout = 25',
    '                         seeded profiles never used for tuning, 4 repeats,',
    '                         prices read 2026-12-21',
    '  --out DIR              Results directory (default: eval/results)',
    '  --pack DIR             Rating-pack directory (default: eval/rating-pack)',
    '  --help                 Show this help',
  ].join('\n');
}

function parseArgs(argv: string[]): CliOptions | null {
  const options: CliOptions = {
    outDir: join('eval', 'results'),
    packDir: join('eval', 'rating-pack'),
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === '--help' || arg === '-h') {
      console.log(usage());
      return null;
    }
    if (arg === '--repeats') {
      const value = Number.parseInt(argv[++i] ?? '', 10);
      if (!Number.isFinite(value) || value < 1) {
        console.error('--repeats needs a positive integer.');
        return null;
      }
      options.repeats = value;
      continue;
    }
    if (arg === '--mock') {
      const value = argv[++i] ?? '';
      if (value === 'off') options.mock = [];
      else if (value === 'correct') options.mock = ['correct'];
      else if (value === 'corrupt') options.mock = ['corrupt'];
      else if (value === 'both') options.mock = ['correct', 'corrupt'];
      else {
        console.error('--mock needs one of: correct, corrupt, both, off.');
        return null;
      }
      continue;
    }
    if (arg === '--scenarios') {
      const value = argv[++i] ?? '';
      options.scenarioIds = value
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id !== '');
      continue;
    }
    if (arg === '--set') {
      const value = argv[++i] ?? '';
      if (value !== 'tuning' && value !== 'heldout') {
        console.error('--set needs one of: tuning, heldout.');
        return null;
      }
      options.set = value;
      continue;
    }
    if (arg === '--out') {
      options.outDir = argv[++i] ?? options.outDir;
      continue;
    }
    if (arg === '--pack') {
      options.packDir = argv[++i] ?? options.packDir;
      continue;
    }
    console.error(`Unknown argument: ${arg}\n${usage()}`);
    return null;
  }
  return options;
}

function pct(rate: number | null, keyPresent: boolean): string {
  if (rate !== null) return `${(rate * 100).toFixed(1)}%`;
  // A null with the key present means no run succeeded — 'pending key'
  // would hide a real failure (24 Nov 2026 live run: 0/95 parseable).
  return keyPresent ? 'no successful runs' : 'pending key';
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options === null) return;
  const config = resolveAiConfig((key) => process.env[key]);
  const keyEnvVar =
    config.provider === 'meta' ? META_API_KEY_ENV : OPENROUTER_API_KEY_ENV;
  const client =
    config.apiKey === undefined
      ? null
      : new OpenAiCompatibleClient(
          config.apiKey,
          config.baseUrl,
          config.provider === 'openrouter' ? { title: 'FinVerse AI' } : {},
        );
  console.log(
    client === null
      ? `No ${keyEnvVar} — running the no-key eval (baseline + mock; live LLM metrics will be pending key).`
      : `API key present — running the live eval with ${config.reasoningModel} (provider: ${config.provider}).`,
  );
  const heldOut = options.set === 'heldout';
  const report = await runEval({
    client,
    keyEnvVar,
    repeats: options.repeats ?? (heldOut ? HELDOUT_REPEATS : undefined),
    mock: options.mock,
    scenarioIds: options.scenarioIds,
    ...(heldOut
      ? {
          scenarios: generateHeldOutScenarios(),
          scenarioSet: `held-out (seed ${HELDOUT_SEED}, ${HELDOUT_COUNT} generated profiles, never used for tuning)`,
          prices: { asOf: HELDOUT_PRICES_AS_OF, priceFor: heldOutPrice },
        }
      : {}),
    onProgress: (done, total, scenarioId) => {
      console.log(`[${done}/${total}] ${scenarioId}`);
    },
  });
  mkdirSync(options.outDir, { recursive: true });
  writeFileSync(
    join(options.outDir, 'eval-results.json'),
    JSON.stringify(report, null, 2),
    'utf8',
  );
  writeFileSync(
    join(options.outDir, 'eval-results.md'),
    renderReportMarkdown(report),
    'utf8',
  );
  const pack = buildRatingPack(report, EVAL_RATING_PACK_SEED);
  writeRatingPack(options.packDir, pack);
  console.log('');
  console.log('=== Evaluation complete ===');
  console.log(
    `Scenarios: ${report.scenariosMeasured} measured, ${report.scenariosUnavailable} unavailable.`,
  );
  console.log(
    `Baseline grounding: ${pct(report.grounding.baseline?.answerRate ?? null, false)} (answers), ${pct(report.grounding.baseline?.checkRate ?? null, false)} (checks).`,
  );
  console.log(
    `LLM grounding: ${pct(report.grounding.llm?.answerRate ?? null, report.keyPresent)} (answers).`,
  );
  console.log(
    `LLM self-consistency: ${pct(report.consistency.llm, report.keyPresent)}.`,
  );
  console.log(
    `Mock correct grounding: ${pct(report.grounding['mock-correct']?.answerRate ?? null, false)}; mock corrupt grounding: ${pct(report.grounding['mock-corrupt']?.answerRate ?? null, false)}.`,
  );
  if (report.pending.length > 0) {
    console.log('Pending:');
    for (const item of report.pending) console.log(`  - ${item}`);
  }
  console.log(`Results: ${join(options.outDir, 'eval-results.md')}`);
  console.log(
    `Rating pack: ${options.packDir} (${pack.outputsCount} outputs).`,
  );
}

main().catch((error: unknown) => {
  console.error(
    'The eval run failed:',
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
