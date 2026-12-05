import assert from "node:assert/strict";
import test from "node:test";
import { PROJECTION_BAND_PP, projectPortfolio } from "../lib/simulator.ts";

const closeTo = (actual, expected, tolerance = 0.01) => {
  assert.ok(
    typeof actual === "number" && Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`,
  );
};

test("projection matches monthly compounding for a known case", () => {
  // ₹100,000 at 10% for 1 year, no contributions:
  // 100000 × (1 + 0.10/12)^12 = 110471.31.
  const series = projectPortfolio({
    startingValue: 100000,
    annualReturnPercent: 10,
    monthlyContribution: 0,
    years: 1,
  });
  assert.equal(series.length, 2);
  assert.deepEqual(series[0], {
    year: 0,
    base: 100000,
    best: 100000,
    worst: 100000,
  });
  closeTo(series[1].base, 110471.31);
  // Best/worst band is ±3 percentage points: 13% → 113803.25,
  // 7% → 107229.01.
  assert.equal(PROJECTION_BAND_PP, 3);
  closeTo(series[1].best, 113803.25);
  closeTo(series[1].worst, 107229.01);
});

test("zero return with contributions adds up exactly", () => {
  // ₹100,000 at 0% with ₹1,000/month for 1 year → ₹112,000 in every
  // case (the band cannot move a 0% base except through the ±3pp
  // band itself — best 3% and worst −3% do move it).
  const series = projectPortfolio({
    startingValue: 100000,
    annualReturnPercent: 0,
    monthlyContribution: 1000,
    years: 1,
  });
  assert.equal(series[1].base, 112000);
  assert.ok(series[1].best > series[1].base);
  assert.ok(series[1].worst < series[1].base);
});

test("contributions compound over a 10-year horizon", () => {
  // ₹100,000 at 8% with ₹5,000/month for 10 years → ₹11,36,694.20
  // (monthly compounding, contribution added after each month's
  // growth, so a contribution earns no return in its own month).
  const series = projectPortfolio({
    startingValue: 100000,
    annualReturnPercent: 8,
    monthlyContribution: 5000,
    years: 10,
  });
  assert.equal(series.length, 11);
  closeTo(series[10].base, 1136694.2);
  // The band brackets the base case at every year.
  for (const row of series) {
    assert.ok(row.worst <= row.base && row.base <= row.best);
  }
});

test("a zero portfolio stays zero without contributions", () => {
  const series = projectPortfolio({
    startingValue: 0,
    annualReturnPercent: 10,
    monthlyContribution: 0,
    years: 5,
  });
  for (const row of series) {
    assert.equal(row.base, 0);
    assert.equal(row.best, 0);
    assert.equal(row.worst, 0);
  }
});

test("projection rejects invalid inputs", () => {
  const base = {
    startingValue: 100000,
    annualReturnPercent: 10,
    monthlyContribution: 0,
    years: 1,
  };
  assert.throws(
    () => projectPortfolio({ ...base, startingValue: -1 }),
    RangeError,
  );
  assert.throws(
    () => projectPortfolio({ ...base, annualReturnPercent: 101 }),
    RangeError,
  );
  assert.throws(
    () => projectPortfolio({ ...base, monthlyContribution: -100 }),
    RangeError,
  );
  assert.throws(() => projectPortfolio({ ...base, years: 0 }), RangeError);
  assert.throws(() => projectPortfolio({ ...base, years: 51 }), RangeError);
  assert.throws(() => projectPortfolio({ ...base, years: 2.5 }), RangeError);
});
