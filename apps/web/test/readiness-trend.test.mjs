import assert from "node:assert/strict";
import test from "node:test";
import {
  reconstructSurplusSeries,
  scorePoint,
} from "../lib/readiness-trend.ts";

test("surplus rate is (income − expenses) / income per month", () => {
  const series = reconstructSurplusSeries([
    { month: "2026-12", income: 100000, expenses: 62143 },
    { month: "2026-11", income: 100000, expenses: 50000 },
  ]);
  assert.deepEqual(
    series.map((p) => p.month),
    ["2026-11", "2026-12"],
  );
  assert.ok(Math.abs(series[0].surplusRate - 0.5) < 1e-9);
  assert.ok(Math.abs(series[1].surplusRate - 0.37857) < 1e-5);
});

test("months with no recorded income are skipped, not invented", () => {
  const series = reconstructSurplusSeries([
    { month: "2026-10", income: 0, expenses: 1000 },
    { month: "2026-11", income: 50000, expenses: 60000 },
  ]);
  assert.deepEqual(series, [{ month: "2026-11", surplusRate: -0.2 }]);
});

test("overspending gives a negative surplus rate", () => {
  const series = reconstructSurplusSeries([
    { month: "2026-11", income: 50000, expenses: 60000 },
  ]);
  assert.equal(series[0].surplusRate, -0.2);
});

test("scorePoint maps 0 and 100 to the chart's bottom and top", () => {
  const pad = { left: 28, right: 8, top: 10, bottom: 22 };
  const bottom = scorePoint(0, 2, 0, 560, 160, pad);
  const top = scorePoint(1, 2, 100, 560, 160, pad);
  assert.equal(bottom.y, 160 - 22);
  assert.equal(top.y, 10);
  assert.ok(bottom.x < top.x);
});

test("scorePoint clamps out-of-range scores instead of breaking the chart", () => {
  const pad = { left: 28, right: 8, top: 10, bottom: 22 };
  assert.equal(scorePoint(0, 1, 120, 560, 160, pad).y, 10);
  assert.equal(scorePoint(0, 1, -5, 560, 160, pad).y, 160 - 22);
});
