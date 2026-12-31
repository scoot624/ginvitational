import test from "node:test";
import assert from "node:assert/strict";
import { cardRows, cellSpan } from "../src/lib/scorecardRows.js";

const players = ["a", "b", "c", "d"].map((id) => ({ id }));
const pairs = { a: ["a", "c"], c: ["a", "c"], b: ["b", "d"], d: ["b", "d"] };
const everyHole = (id) => pairs[id];
const first12 = (id, h) => (h <= 12 ? pairs[id] : [id]);
const none = () => null;
const shape = (rows) => rows.map((r) => r.players.map((p) => p.id).join(""));

test("own ball: a row each, nothing merged", () => {
  const rows = cardRows(players, (id) => [id], none);
  assert.deepEqual(shape(rows), ["a", "b", "c", "d"]);
  assert.equal(cellSpan(rows, 0, [1], (id) => [id], none), 1);
});

test("scramble: one row per team", () => {
  assert.deepEqual(shape(cardRows(players, everyHole, none)), ["ac", "bd"]);
});

test("team ball on some holes: partners sit together and share one cell on those holes only", () => {
  const rows = cardRows(players, first12, none);
  assert.deepEqual(shape(rows), ["a", "c", "b", "d"]);
  assert.deepEqual([cellSpan(rows, 0, [1], first12, none), cellSpan(rows, 1, [1], first12, none)], [2, 0]);
  assert.deepEqual([cellSpan(rows, 0, [13], first12, none), cellSpan(rows, 1, [13], first12, none)], [1, 1]);
  // a total merges only when every hole in it was the team's ball
  const front = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const back = [10, 11, 12, 13, 14, 15, 16, 17, 18];
  assert.equal(cellSpan(rows, 0, front, first12, none), 2);
  assert.equal(cellSpan(rows, 0, back, first12, none), 1);
});

test("partners whose saved scores differ are both shown", () => {
  const scoreOf = (id, h) => (h === 3 ? (id === "a" ? 4 : id === "c" ? 5 : null) : null);
  const rows = cardRows(players, everyHole, scoreOf);
  assert.deepEqual(shape(rows), ["a", "c", "bd"]);
  assert.equal(cellSpan(rows, 0, [3], everyHole, scoreOf), 1);
  assert.equal(cellSpan(rows, 0, [4], everyHole, scoreOf), 2);
});
