import test from "node:test";
import assert from "node:assert/strict";
import { afterScore, holeOrder, makeUndo, openingEntry, otherScores, scoreButtons, scoreMark, scoredText, shortInitials, stepHole } from "../src/lib/scoreEntry.js";
import { PARS } from "../src/lib/course.js";

const solo = (id) => ({ key: id, players: [{ id, name: id.toUpperCase() }] });
const four = ["a", "b", "c", "d"].map(solo);

// saved: ["a1", "b1"] = a and b are answered on hole 1
const env = (saved, entriesOn = () => four, extra = {}) => {
  const have = new Set(saved);
  return { entriesOn, isAnswered: (e, h) => have.has(`${e.key}${h}`), ...extra };
};
const allOf = (holes, keys = ["a", "b", "c", "d"]) => holes.flatMap((h) => keys.map((k) => `${k}${h}`));
const order = holeOrder(1);

// ---------------------------------------------------------------- buttons

test("buttons show the real stroke count for the hole's par", () => {
  assert.deepEqual(scoreButtons(4).map((b) => [b.key, b.score, b.mark]), [
    ["eagle", 2, "double-circle"],
    ["birdie", 3, "circle"],
    ["par", 4, "none"],
    ["bogey", 5, "square"],
    ["double", 6, "double-square"],
    ["triple", 7, "double-square"],
    ["quadruple", 8, "double-square"],
  ]);
  assert.deepEqual(scoreButtons(3).map((b) => b.score), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(scoreButtons(5).map((b) => b.score), [3, 4, 5, 6, 7, 8, 9]);
  for (const par of PARS) assert.equal(scoreButtons(par).length, 7);
});

test("marks cover scores beyond the buttons", () => {
  assert.equal(scoreMark(2, 5), "double-circle"); // albatross
  assert.equal(scoreMark(12, 4), "double-square");
});

test("Other offers every score without its own button, up to the limit", () => {
  assert.deepEqual(otherScores(4, 12), [1, 9, 10, 11, 12]);
  assert.deepEqual(otherScores(3, 9), [8, 9]);
  assert.deepEqual(otherScores(5, 11), [1, 2, 10, 11]);
});

test("initials for the scorecard, told apart when two players share them", () => {
  assert.deepEqual(shortInitials(["Scott Jones", "Mary Ann Lee", "Madonna", "bob baker"]), ["SJ", "ML", "Ma", "BB"]);
  assert.deepEqual(shortInitials(["Scott Jones", "Sam Johnson"]), ["ScJ", "SaJ"]);
  assert.deepEqual(shortInitials(["Scott Jones", "Scott Johnson", ""]), ["SJ1", "SJ2", "?"]);
});

// ---------------------------------------------------------------- moving between holes

test("holes follow the group's starting hole and stop at both ends", () => {
  assert.deepEqual(holeOrder(1), Array.from({ length: 18 }, (_, i) => i + 1));
  const shotgun = holeOrder(7);
  assert.deepEqual([shotgun[0], shotgun[11], shotgun[12], shotgun[17]], [7, 18, 1, 6]);
  assert.equal(new Set(shotgun).size, 18);
  assert.deepEqual(holeOrder(null), holeOrder(1));
  assert.equal(stepHole(shotgun, 18, "next"), 1);
  assert.equal(stepHole(shotgun, 1, "prev"), 18);
  assert.equal(stepHole(shotgun, 7, "prev"), null);
  assert.equal(stepHole(shotgun, 6, "next"), null);
});

test("a hole opens on the first player without a score, or the first player when all are in", () => {
  assert.equal(openingEntry(1, env(["a1"])), "b");
  assert.equal(openingEntry(1, env(allOf([1]))), "a");
  assert.equal(openingEntry(1, env([], () => [])), null);
});

// ---------------------------------------------------------------- who is next

test("goes player by player, then to the next hole", () => {
  assert.deepEqual(afterScore({ hole: 1, entryKey: "a", order }, env([])), { hole: 1, entryKey: "b", done: false });
  assert.deepEqual(afterScore({ hole: 1, entryKey: "d", order }, env(["a1", "b1", "c1"])), { hole: 2, entryKey: "a", done: false });
});

test("comes back for a player who was skipped before leaving the hole", () => {
  assert.deepEqual(afterScore({ hole: 1, entryKey: "d", order }, env(["b1", "c1"])), { hole: 1, entryKey: "a", done: false });
});

test("the score just tapped counts even before the save catches up", () => {
  const r = afterScore({ hole: 1, entryKey: "d", order }, env(["a1", "b1", "c1"])); // d1 not in the saved scores yet
  assert.equal(r.hole, 2);
});

test("fixing a score that was already in stays put", () => {
  assert.deepEqual(afterScore({ hole: 3, entryKey: "b", order, corrected: true }, env(allOf([1, 2, 3]))), { hole: 3, entryKey: "b", done: false });
});

test("skips holes already entered, wraps on a shotgun start, and returns for a missed hole", () => {
  assert.equal(afterScore({ hole: 1, entryKey: "d", order }, env(["a1", "b1", "c1", ...allOf([2, 3])])).hole, 4);
  assert.equal(afterScore({ hole: 18, entryKey: "d", order: holeOrder(7) }, env([...allOf(holeOrder(7).slice(0, 11)), "a18", "b18", "c18"])).hole, 1);
  const missed5 = allOf(order.filter((h) => h !== 5)).filter((k) => k !== "d18");
  assert.deepEqual(afterScore({ hole: 18, entryKey: "d", order }, env(missed5)), { hole: 5, entryKey: "a", done: false });
});

test("the last score of the round is done, and so is a fix made afterwards", () => {
  const all = allOf(order);
  assert.deepEqual(afterScore({ hole: 18, entryKey: "d", order }, env(all.filter((k) => k !== "d18"))), { hole: 18, entryKey: "d", done: true });
  assert.equal(afterScore({ hole: 4, entryKey: "a", order, corrected: true }, env(all)).done, true);
});

test("teams sharing a ball on some holes: entries are looked up for the hole being opened", () => {
  const pair = (x, y) => ({ key: `${x}-${y}`, players: [{ id: x, name: x }, { id: y, name: y }] });
  const entriesOn = (h) => (h === 2 ? [pair("a", "b"), pair("c", "d")] : four);
  assert.deepEqual(afterScore({ hole: 1, entryKey: "d", order }, env(["a1", "b1", "c1"], entriesOn)), { hole: 2, entryKey: "a-b", done: false });
  assert.deepEqual(afterScore({ hole: 2, entryKey: "a-b", order }, env(allOf([1]), entriesOn)), { hole: 2, entryKey: "c-d", done: false });
  assert.deepEqual(afterScore({ hole: 2, entryKey: "c-d", order }, env([...allOf([1]), "a-b2"], entriesOn)), { hole: 3, entryKey: "a", done: false });
});

test("four-ball: an old hole where a partner picked up doesn't call the round back", () => {
  // hole 3 has no score for b (picked up, and this phone has since reloaded so it no longer knows why)
  const saved = allOf(order).filter((k) => k !== "b3" && k !== "d18");
  assert.equal(afterScore({ hole: 18, entryKey: "d", order }, env(saved)).hole, 3); // tournament rule: it is missing
  const done = afterScore({ hole: 18, entryKey: "d", order }, env(saved, () => four, { isHoleDone: (h) => h !== 18 }));
  assert.equal(done.done, true);
});

// ---------------------------------------------------------------- undo

test("undo remembers what was there, including nothing, for each partner on a shared ball", () => {
  const scores = { a: 5 };
  const scoreOf = (id) => scores[id];
  assert.deepEqual(makeUndo(solo("a"), 7, scoreOf), { hole: 7, entryKey: "a", restore: { a: 5 } });
  const team = { key: "a-b", players: [{ id: "a", name: "Ann" }, { id: "b", name: "Bob" }] };
  assert.deepEqual(makeUndo(team, 7, scoreOf).restore, { a: 5, b: null });
  assert.equal(scoredText(team, 7, 4), "Ann / Bob: 4 on hole 7");
  assert.equal(scoredText(solo("a"), 7, null), "A: no score on hole 7");
});

test("undo works for Quick Match, where players are positions starting at 0", () => {
  const entry = { key: "0", players: [{ id: 0, name: "Scott" }] };
  assert.deepEqual(makeUndo(entry, 1, () => undefined).restore, { 0: null });
});
