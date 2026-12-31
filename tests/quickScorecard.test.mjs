import test from "node:test";
import assert from "node:assert/strict";
import { holesHoldingUp, withUnsent } from "../src/lib/quickScorecard.js";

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
