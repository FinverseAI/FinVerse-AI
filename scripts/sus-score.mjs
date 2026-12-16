#!/usr/bin/env node
/**
 * Scores the FinVerse user testing CSVs (docs/user-testing/).
 *
 *   node scripts/sus-score.mjs <sus-responses.csv> [task-results.csv]
 *
 * SUS (Brooke, 1996): odd items score (answer - 1), even items
 * (5 - answer); the sum times 2.5 gives 0-100. The 95% confidence
 * interval uses the t distribution, because study samples are small.
 * Rows with a missing or out-of-range SUS answer are reported and left
 * out, never guessed.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Two-sided 95% t critical values for 1-30 degrees of freedom. */
const T95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201,
  2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074,
  2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];

export function tCritical(df) {
  if (df < 1) return Number.NaN;
  return df <= T95.length ? T95[df - 1] : 1.96;
}

/** One participant's SUS score from ten 1-5 answers. */
export function susScore(answers) {
  if (!Array.isArray(answers) || answers.length !== 10) {
    throw new Error("SUS needs exactly 10 answers");
  }
  let sum = 0;
  answers.forEach((answer, index) => {
    if (!Number.isInteger(answer) || answer < 1 || answer > 5) {
      throw new Error(`answer ${index + 1} must be a whole number from 1 to 5`);
    }
    sum += index % 2 === 0 ? answer - 1 : 5 - answer;
  });
  return sum * 2.5;
}

export function describe(values) {
  const n = values.length;
  if (n === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const median =
    n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const sd =
    n > 1
      ? Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1))
      : 0;
  const half = n > 1 ? (tCritical(n - 1) * sd) / Math.sqrt(n) : Number.NaN;
  return {
    n,
    mean,
    median,
    sd,
    min: sorted[0],
    max: sorted[n - 1],
    ciLow: mean - half,
    ciHigh: mean + half,
  };
}

export function parseCsv(text) {
  const lines = text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""]));
  });
}

/** SUS and optional B1-B4 summaries from sus-responses.csv rows. */
export function summariseSus(rows) {
  const scores = [];
  const skipped = [];
  const extra = { b1: [], b2: [], b3: [], b4: [] };
  for (const row of rows) {
    const answers = Array.from({ length: 10 }, (_, i) =>
      Number(row[`q${i + 1}`]),
    );
    try {
      scores.push({ participant: row.participant, score: susScore(answers) });
    } catch (error) {
      skipped.push({ participant: row.participant, reason: error.message });
    }
    for (const key of Object.keys(extra)) {
      const value = Number(row[key]);
      if (
        row[key] !== "" &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= 5
      )
        extra[key].push(value);
    }
  }
  return {
    scores,
    skipped,
    sus: describe(scores.map((s) => s.score)),
    extra: Object.fromEntries(
      Object.entries(extra).map(([k, v]) => [k, describe(v)]),
    ),
  };
}

const RESULT = {
  done: "done",
  completed: "done",
  partly: "partly",
  partial: "partly",
  not: "not",
  "not done": "not",
  failed: "not",
};

/** Per-task completion, median time and mean ease from task-results.csv rows. */
export function summariseTasks(rows) {
  const byTask = new Map();
  for (const row of rows) {
    const task = row.task;
    if (!task) continue;
    const entry = byTask.get(task) ?? {
      done: 0,
      partly: 0,
      not: 0,
      unknown: 0,
      seconds: [],
      ease: [],
      errors: [],
    };
    const result = RESULT[(row.result ?? "").toLowerCase()];
    if (result) entry[result] += 1;
    else entry.unknown += 1;
    for (const [field, list] of [
      ["seconds", entry.seconds],
      ["ease", entry.ease],
      ["errors", entry.errors],
    ]) {
      if (row[field] !== "" && Number.isFinite(Number(row[field])))
        list.push(Number(row[field]));
    }
    byTask.set(task, entry);
  }
  return [...byTask.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([task, e]) => ({
      task,
      done: e.done,
      partly: e.partly,
      not: e.not,
      unknown: e.unknown,
      medianSeconds: describe(e.seconds)?.median ?? null,
      meanEase: describe(e.ease)?.mean ?? null,
      meanErrors: describe(e.errors)?.mean ?? null,
    }));
}

const fmt = (value, digits = 1) =>
  value === null || value === undefined || Number.isNaN(value)
    ? "-"
    : value.toFixed(digits);

function main(susPath, tasksPath) {
  const sus = summariseSus(parseCsv(readFileSync(susPath, "utf8")));
  console.log("SUS");
  if (!sus.sus) {
    console.log("  No complete responses yet.");
  } else {
    const s = sus.sus;
    console.log(`  n = ${s.n}`);
    console.log(
      `  mean ${fmt(s.mean)}  (95% CI ${fmt(s.ciLow)} to ${fmt(s.ciHigh)})`,
    );
    console.log(
      `  median ${fmt(s.median)}, lowest ${fmt(s.min)}, highest ${fmt(s.max)}, SD ${fmt(s.sd)}`,
    );
    for (const { participant, score } of sus.scores)
      console.log(`  ${participant}: ${fmt(score)}`);
  }
  for (const { participant, reason } of sus.skipped)
    console.log(`  left out ${participant}: ${reason}`);
  console.log("FinVerse AI questions (mean, 1-5)");
  for (const [key, d] of Object.entries(sus.extra))
    console.log(
      `  ${key.toUpperCase()}: ${d ? `${fmt(d.mean, 2)} (n = ${d.n})` : "-"}`,
    );
  if (tasksPath) {
    const tasks = summariseTasks(parseCsv(readFileSync(tasksPath, "utf8")));
    console.log("Tasks");
    console.log(
      "  task | done | partly | not | median s | mean ease | mean errors",
    );
    for (const t of tasks)
      console.log(
        `  ${t.task} | ${t.done} | ${t.partly} | ${t.not} | ${fmt(t.medianSeconds, 0)} | ${fmt(t.meanEase)} | ${fmt(t.meanErrors)}${t.unknown ? ` (${t.unknown} rows with an unknown result)` : ""}`,
      );
    if (tasks.length === 0) console.log("  No task rows yet.");
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [susPath, tasksPath] = process.argv.slice(2);
  if (!susPath) {
    console.error(
      "Usage: node scripts/sus-score.mjs <sus-responses.csv> [task-results.csv]",
    );
    process.exit(1);
  }
  main(susPath, tasksPath);
}
