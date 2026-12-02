import assert from "node:assert/strict";
import test from "node:test";
import {
  GOAL_MILESTONES,
  goalMilestones,
  isGoalComplete,
} from "../lib/goal-milestones.ts";

test("milestone marks sit at 25, 50 and 75 percent", () => {
  assert.deepEqual([...GOAL_MILESTONES], [25, 50, 75]);
});

test("ticks turn reached as progress passes each mark", () => {
  assert.deepEqual(goalMilestones(40), [
    { at: 25, reached: true },
    { at: 50, reached: false },
    { at: 75, reached: false },
  ]);
  assert.deepEqual(goalMilestones(75), [
    { at: 25, reached: true },
    { at: 50, reached: true },
    { at: 75, reached: true },
  ]);
});

test("a goal at 50% — the guest emergency fund — is not complete", () => {
  assert.equal(isGoalComplete(50), false);
  assert.deepEqual(goalMilestones(50), [
    { at: 25, reached: true },
    { at: 50, reached: true },
    { at: 75, reached: false },
  ]);
});

test("100% is complete; more than 100% is also complete", () => {
  assert.equal(isGoalComplete(100), true);
  assert.equal(isGoalComplete(120), true);
  assert.equal(isGoalComplete(null), false);
});

test("null progress while loading: no ticks reached, not complete", () => {
  assert.deepEqual(
    goalMilestones(null).map((m) => m.reached),
    [false, false, false],
  );
});
