import assert from "node:assert/strict";
import test from "node:test";
import { upcomingHolidays } from "../lib/market-holidays.ts";

const holidays = [
  { date: "2026-12-25", name: "Christmas" },
  { date: "2026-11-08", name: "Gurunanak Jayanti" },
  { date: "2027-01-26", name: "Republic Day" },
  { date: "2026-12-31", name: "New Year Eve" },
];

test("past holidays are dropped, upcoming ones stay in date order", () => {
  assert.deepEqual(upcomingHolidays(holidays, "2026-12-02"), [
    { date: "2026-12-25", name: "Christmas" },
    { date: "2026-12-31", name: "New Year Eve" },
    { date: "2027-01-26", name: "Republic Day" },
  ]);
});

test("a holiday today counts as upcoming", () => {
  assert.deepEqual(upcomingHolidays(holidays, "2026-12-25"), [
    { date: "2026-12-25", name: "Christmas" },
    { date: "2026-12-31", name: "New Year Eve" },
    { date: "2027-01-26", name: "Republic Day" },
  ]);
});

test("an empty list stays empty — no holidays are invented", () => {
  assert.deepEqual(upcomingHolidays([], "2026-12-02"), []);
});
