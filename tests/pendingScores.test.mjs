import test from "node:test";
import assert from "node:assert/strict";
import { isDue, queueScores, releaseScores, unqueueScores } from "../src/features/scoring/pendingScores.js";

const s = (player_id, score, extra = {}) => ({ player_id, hole: 1, round_id: "r", score, ...extra });
const opts = (now) => ({ now, holdMs: 8000 });

test("a tapped score waits for its Undo; the next tap lets it go", () => {
  const one = queueScores([], [s("a", 4)], opts(1000));
  assert.deepEqual(one, [s("a", 4, { dueAt: 9000 })]);
  assert.equal(isDue(one[0], 8999), false);
  assert.equal(isDue(one[0], 9000), true);
  const two = queueScores(one, [s("b", 5)], opts(2000));
  assert.deepEqual(two.map((q) => [q.player_id, isDue(q, 2000)]), [["a", true], ["b", false]]);
});

test("scores queued by an older version of the app are due", () => {
  assert.equal(isDue(s("a", 4), 0), true);
  assert.deepEqual(releaseScores([s("a", 4)], 5), [s("a", 4)]);
});

test("undo before it was sent: it just never happened", () => {
  const q = queueScores([], [s("a", 1)], opts(1000));
  assert.deepEqual(unqueueScores(q, { before: [s("a", null)] }, 3000), []);
  const fix = queueScores([], [s("a", 6)], opts(1000));
  assert.deepEqual(unqueueScores(fix, { before: [s("a", 4)] }, 3000), []); // the 4 is still in the database
});

test("undo a change to a score that was itself still waiting (offline): the earlier one waits again", () => {
  const earlier = s("a", 4, { dueAt: 500 });
  const q = queueScores([earlier], [s("a", 6)], opts(1000));
  assert.deepEqual(unqueueScores(q, { before: [s("a", 4)], queued: [earlier] }, 3000), [s("a", 4, { dueAt: 3000 })]);
});

test("undo after it was sent: put the old score back, or remove a first one", () => {
  assert.deepEqual(unqueueScores([], { before: [s("a", 4)] }, 9500), [s("a", 4, { dueAt: 9500 })]);
  const onItsWay = [s("a", 1, { dueAt: 9000 })];
  assert.deepEqual(unqueueScores(onItsWay, { before: [s("a", null)] }, 9500), [s("a", null, { dueAt: 9500 })]);
});

test("a shared ball is undone for every partner, and nobody else", () => {
  const q = queueScores([s("c", 3, { dueAt: 0 })], [s("a", 4), s("b", 4)], opts(1000));
  assert.deepEqual(unqueueScores(q, { before: [s("a", null), s("b", 5)] }, 2000), [s("c", 3, { dueAt: 0 })]);
});
