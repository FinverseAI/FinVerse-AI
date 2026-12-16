// The user testing kit's SUS scorer (scripts/sus-score.mjs). Inputs are
// constructed answer patterns with known SUS results, not study data.
import assert from "node:assert/strict";
import test from "node:test";

const {
  susScore,
  describe,
  parseCsv,
  summariseSus,
  summariseTasks,
  tCritical,
} = await import("../../../scripts/sus-score.mjs");

test("SUS scores the extremes and the midpoint", () => {
  assert.equal(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), 100);
  assert.equal(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), 0);
  assert.equal(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), 50);
});

test("SUS reverses only the even items", () => {
  // All 4s: odd items give 3 each, even items give 1 each -> 20 x 2.5.
  assert.equal(susScore([4, 4, 4, 4, 4, 4, 4, 4, 4, 4]), 50);
  assert.equal(susScore([4, 2, 4, 2, 4, 2, 4, 2, 4, 2]), 75);
});

test("SUS refuses incomplete or out-of-range answers", () => {
  assert.throws(() => susScore([5, 1, 5]), /exactly 10/);
  assert.throws(() => susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 6]), /answer 10/);
  assert.throws(
    () => susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, Number.NaN]),
    /answer 10/,
  );
});

test("the confidence interval uses t for small samples", () => {
  assert.equal(tCritical(4), 2.776);
  assert.equal(tCritical(40), 1.96);
  const d = describe([50, 60, 70, 80, 90]);
  assert.equal(d.mean, 70);
  assert.equal(d.median, 70);
  // sd = sqrt(250) ~ 15.81; half-width = 2.776 x 15.81 / sqrt(5) ~ 19.63
  assert.ok(Math.abs(d.ciLow - 50.37) < 0.01);
  assert.ok(Math.abs(d.ciHigh - 89.63) < 0.01);
});

test("summaries leave out bad rows instead of guessing", () => {
  const rows = parseCsv(
    "participant,q1,q2,q3,q4,q5,q6,q7,q8,q9,q10,b1,b2,b3,b4\n" +
      "P01,5,1,5,1,5,1,5,1,5,1,4,4,5,2\n" +
      "P02,3,3,3,3,3,3,3,3,3,,3,,,\n",
  );
  const s = summariseSus(rows);
  assert.equal(s.sus.n, 1);
  assert.equal(s.sus.mean, 100);
  assert.equal(s.skipped[0].participant, "P02");
  assert.equal(s.extra.b1.n, 2);
  assert.equal(s.extra.b2.n, 1);
});

test("tasks count results and take the median time", () => {
  const rows = parseCsv(
    "participant,task,result,seconds,errors,ease\n" +
      "P01,2,done,40,0,6\nP02,2,partly,90,1,4\nP03,2,not,180,3,2\nP01,10,done,30,0,7\n",
  );
  const [t2, t10] = summariseTasks(rows);
  assert.equal(t2.task, "2");
  assert.deepEqual([t2.done, t2.partly, t2.not], [1, 1, 1]);
  assert.equal(t2.medianSeconds, 90);
  assert.equal(t2.meanEase, 4);
  assert.equal(t10.task, "10");
});

test("the empty kit files parse to nothing", async () => {
  const { readFileSync } = await import("node:fs");
  const sus = parseCsv(
    readFileSync(
      new URL("../../../docs/user-testing/sus-responses.csv", import.meta.url),
      "utf8",
    ),
  );
  const tasks = parseCsv(
    readFileSync(
      new URL("../../../docs/user-testing/task-results.csv", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(sus.length, 0, "the kit ships without results");
  assert.equal(tasks.length, 0, "the kit ships without results");
});
