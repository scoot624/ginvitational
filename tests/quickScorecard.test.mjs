import test from "node:test";
import assert from "node:assert/strict";
import { quickTotals } from "../src/lib/quickScorecard.js";
import { PARS } from "../src/lib/course.js";

test("adds up out, in, total and to par over the holes played", () => {
  assert.deepEqual(quickTotals({ 1: 5, 9: 5, 10: 3 }, PARS), { out: 10, in: 3, total: 13, played: 3, toPar: 0 });
  assert.deepEqual(quickTotals(undefined, PARS), { out: 0, in: 0, total: 0, played: 0, toPar: 0 });
});
