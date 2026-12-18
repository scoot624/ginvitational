import test from "node:test";
import assert from "node:assert/strict";
import { ROUND_OVERALL } from "../src/lib/config.js";
import { computeGameRows } from "../src/lib/gameCalc.js";
import { activeGamesOf, buildGameResults } from "../src/lib/gameResults.js";

const PARS = [4, 4, 4, 3, 4, 3, 5, 3, 5, 4, 3, 5, 3, 4, 5, 4, 4, 5];
const STROKE_INDEX = [12, 10, 4, 14, 2, 8, 6, 18, 16, 9, 3, 17, 13, 5, 15, 1, 11, 7];
const players = [
  { id: "p1", name: "Ann Able", handicap: 10 },
  { id: "p2", name: "Bob Best", handicap: 20 },
  { id: "p3", name: "Cy Cole", handicap: 4 },
  { id: "p4", name: "Di Dunn", handicap: 8 },
];
const playersById = new Map(players.map((p) => [p.id, p]));
const games = [
  { id: "g1", name: "Individual", format: "individual_net", handicap_pct: 100, counting_rule: { scoresCounted: 1, slots: ["net"] }, active: true, sort_order: 0 },
  { id: "g2", name: "Better Ball", format: "better_ball_2", handicap_pct: 90, counting_rule: { scoresCounted: 1, slots: ["net"] }, active: true, sort_order: 1 },
  { id: "g3", name: "Switched off", format: "individual_gross", handicap_pct: 100, counting_rule: { scoresCounted: 1, slots: ["gross"] }, active: false, sort_order: 2 },
];
const teams = [{ id: "t1", game_id: "g2", name: "A" }, { id: "t2", game_id: "g2", name: "B" }];
const teamMembersByTeam = new Map([["t1", ["p1", "p2"]], ["t2", ["p3", "p4"]]]);
const ctxBase = { players, teams, teamMembersByTeam, playersById, PARS, STROKE_INDEX, fieldOffset: 0 };
const rounds = [{ id: "r1" }, { id: "r2" }];
// round 1: everyone through 3 holes, except Bob who has only posted hole 1 (a half-entered hole for his team); round 2: Ann and Bob, 2 holes
const scoreMap = (rows) => new Map(rows.map(([id, holes]) => [id, holes]));
const scoresByRoundThenPlayer = new Map([
  ["r1", scoreMap([["p1", { 1: 4, 2: 5, 3: 4 }], ["p2", { 1: 5 }], ["p3", { 1: 4, 2: 4, 3: 4 }], ["p4", { 1: 5, 2: 5, 3: 6 }]])],
  ["r2", scoreMap([["p1", { 1: 4, 2: 4 }], ["p2", { 1: 6, 2: 5 }]])],
]);
const creditByRound = new Map();
const args = { games, ctxBase, rounds, scoresByRoundThenPlayer, creditByRound, scores: [] };

test("only active games are in the results, in the order given", () => {
  assert.deepEqual(activeGamesOf(games).map((g) => g.id), ["g1", "g2"]);
  const r = buildGameResults({ ...args, roundSelection: "r1" });
  assert.deepEqual(r.map((x) => x.game.id), ["g1", "g2"]);
});

test("a round's rows are exactly what the game scoring gives for that round", () => {
  const r = buildGameResults({ ...args, roundSelection: "r1" });
  const direct = computeGameRows(games[1], { ...ctxBase, scoresByPlayer: scoresByRoundThenPlayer.get("r1"), credit: undefined });
  assert.deepEqual(r[1].rows, direct);
});

test("a team's name, its counted holes and its place come from the same rows the Leaderboard shows", () => {
  const [, team] = buildGameResults({ ...args, roundSelection: "r1" });
  const a = team.rows.find((t) => t.id === "t1");
  const b = team.rows.find((t) => t.id === "t2");
  assert.equal(a.name, "Able / Best");
  assert.equal(a.holesPlayed, 3); // Better Ball counts a hole once either partner has posted it
  assert.equal(b.holesPlayed, 3);
  assert.ok(team.rows.every((t) => Number.isInteger(t.displayRank)));
  assert.deepEqual(team.rows.map((t) => t.id), [...team.rows].sort((x, y) => x.displayRank - y.displayRank).map((t) => t.id));
});

test("the Overall total adds up every round, and 'no round yet' falls back to everything", () => {
  const overall = buildGameResults({ ...args, roundSelection: ROUND_OVERALL });
  const ann = overall[0].rows.find((p) => p.id === "p1");
  assert.equal(ann.holesPlayed, 5); // 3 in round 1 + 2 in round 2
  const legacy = buildGameResults({ ...args, roundSelection: null, scores: [{ player_id: "p1", hole: 1, score: 4, round_id: "r1" }] });
  assert.equal(legacy[0].rows.find((p) => p.id === "p1").holesPlayed, 1);
});
