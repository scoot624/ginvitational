import test from "node:test";
import assert from "node:assert/strict";
import { holesHoldingUp, quickTotals, withUnsent } from "../src/lib/quickScorecard.js";
import { PARS } from "../src/lib/course.js";

test("adds up out, in, total and to par over the holes played", () => {
  assert.deepEqual(quickTotals({ 1: 5, 9: 5, 10: 3 }, PARS), { out: 10, in: 3, total: 13, played: 3, toPar: 0 });
  assert.deepEqual(quickTotals(undefined, PARS), { out: 0, in: 0, total: 0, played: 0, toPar: 0 });
});

test("unsent scores show on top of the match's own, and only for that match", () => {
  const scores = { 0: { 1: 4, 2: 5 }, 1: { 1: 5 } };
  const q = (player_id, hole, score, round_id = "m") => ({ player_id, hole, score, round_id });
  assert.deepEqual(withUnsent(scores, [q(0, 2, 6), q(1, 2, 4), q(0, 1, null), q(1, 1, 9, "other")], "m"), { 0: { 2: 6 }, 1: { 1: 5, 2: 4 } });
  assert.deepEqual(scores, { 0: { 1: 4, 2: 5 }, 1: { 1: 5 } }); // untouched
  assert.deepEqual(withUnsent(undefined, [q(0, 1, 4)], "m"), { 0: { 1: 4 } });
});

test("holes holding up the bets are the gaps before the last result", () => {
  const has = (...hs) => (h) => hs.includes(h);
  assert.deepEqual(holesHoldingUp([1, 2, 3, 4, 5], has(1, 2)), []);
  assert.deepEqual(holesHoldingUp([1, 2, 3, 4, 5], has(1, 3, 5)), [2, 4]);
  assert.deepEqual(holesHoldingUp([10, 11, 12, 1], has(10, 1)), [11, 12]);
  assert.deepEqual(holesHoldingUp([1, 2], has()), []);
});
