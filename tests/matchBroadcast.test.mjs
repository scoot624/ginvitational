import test from "node:test";
import assert from "node:assert/strict";
import { planPosts, safeDedupeKey } from "../src/lib/broadcastEngine.js";
import { computeMatchResult } from "../src/lib/matchPlay.js";
import { computeMatchEvents, fmtPts, sidePlayersName } from "../src/lib/matchBroadcast.js";

const PARS = [4, 4, 4, 3, 4, 3, 5, 3, 5, 4, 3, 5, 3, 4, 5, 4, 4, 5];
const STROKE_INDEX = [12, 10, 4, 14, 2, 8, 6, 18, 16, 9, 3, 17, 13, 5, 15, 1, 11, 7];
const NOW = Date.UTC(2026, 9, 3, 15, 0, 0);
const MIN = 60_000;
const cupGame = { id: "g1", name: "Ryder Cup", format: "ryder_cup", config: { sideA: { name: "USA" }, sideB: { name: "Europe" } } };
const P = (id, name) => ({ id, name, handicap: 0 });
const pair = (a, b) => [P(a, `Pat ${a}`), P(b, `Pat ${b}`)];

/**
 * A match from a string of hole results, in play order: a = side A wins the hole, b = side B wins, h = halved.
 * Played gross (no handicap) so what you type is what happens. Returns an entry as the board has them.
 */
function match(id, roundId, sideA, sideB, holes, type = "fourball") {
  const scores = new Map();
  [...sideA, ...sideB].forEach((p) => scores.set(p.id, {}));
  [...holes].forEach((ch, i) => {
    const hole = i + 1;
    for (const p of sideA) scores.get(p.id)[hole] = ch === "b" ? 5 : 4;
    for (const p of sideB) scores.get(p.id)[hole] = ch === "a" ? 5 : 4;
  });
  const m = { id, round_id: roundId, match_type: type, sort_order: 0 };
  const result = computeMatchResult({ ...m, sideA, sideB }, { scoresByPlayer: scores, PARS, STROKE_INDEX, handicapMode: "gross", handicapPct: 100, fieldOffset: 0, startHole: 1, pointsWin: 1, pointsHalf: 0.5 });
  return { match: m, roundId, result, sideA, sideB };
}
const ctx = (entries, over = {}) => ({
  now: NOW,
  game: cupGame,
  label: "",
  entries,
  roundLabels: new Map([["sat", "Saturday"], ["sun", "Sunday"]]),
  expectedRounds: new Set(),
  lastScoreMs: new Map(entries.map((e) => [e.match.id, NOW - 2 * MIN])),
  messages: [],
  holeEvents: false,
  roundId: "sat",
  pars: PARS,
  roundScores: new Map(),
  scoreTimes: {},
  ...over,
});
const saved = (events) => events.map((e, i) => ({ id: `m${i}`, kind: e.kind, dedupe_key: safeDedupeKey(e.dedupe), created_at: new Date(NOW - 30 * MIN).toISOString(), player_id: null }));
const kinds = (events) => events.map((e) => e.kind);
const A1 = pair("a1", "a2"), B1 = pair("b1", "b2"), A2 = pair("a3", "a4"), B2 = pair("b3", "b4");

test("points read like a golfer writes them", () => {
  assert.deepEqual([0, 0.5, 1, 2.5, 14, 14.5].map(fmtPts), ["0", "½", "1", "2½", "14", "14½"]);
});

test("a pair is named by last names, a single player by first name and initial", () => {
  assert.equal(sidePlayersName(pair("x", "y")), "x/y");
  assert.equal(sidePlayersName([P("s", "Scott Johnstone")]), "Scott J.");
});

test("a finished match: who won, the margin, and the Cup score; the first result simply leads", () => {
  const e = [match("m1", "sat", A1, B1, "aaaaahhhhhhhhh")]; // A is 5 up after 14 with 4 to play: wins 5&4
  assert.equal(e[0].result.status, "final");
  const out = computeMatchEvents(ctx(e, { expectedRounds: new Set(["sat", "sun"]) })); // Sunday still to come
  assert.equal(out.length, 2); // the result, and the day's recap saved hidden (it rides on the result card)
  assert.equal(out[0].kind, "match_result");
  assert.match(out[0].text, /a1\/a2 \(USA\)/);
  assert.match(out[0].text, /b1\/b2/);
  assert.match(out[0].text, /5&4/);
  assert.match(out[0].text, /USA lead the Cup 1–0\./);
});

test("a match won on the last hole says UP, and a halved match says so and splits the point", () => {
  const up = match("m1", "sat", A1, B1, "ahhhhhhhhhhhhhhhhh");
  assert.equal(up.result.holesPlayed, 18);
  assert.match(computeMatchEvents(ctx([up]))[0].text, /1 UP/);
  const halved = match("m2", "sat", A2, B2, "hhhhhhhhhhhhhhhhhh");
  const out = computeMatchEvents(ctx([halved]));
  assert.match(out[0].text, /halve|halved/);
  assert.match(out[0].text, /The Cup is all square at ½–½\./);
});

test("a result that turns the Cup around says the lead changed hands", () => {
  const first = match("m1", "sat", A1, B1, "bbbbbbbbbbbbbbbbbb"); // Europe wins
  const second = match("m2", "sat", A2, B2, "aaaaaaaaaaaaaaaaaa"); // USA wins: 1-1
  const third = match("m3", "sat", pair("a5", "a6"), pair("b5", "b6"), "aaaaaaaaaaaaaaaaaa"); // USA wins: 2-1, a change of lead
  const log = saved(computeMatchEvents(ctx([first, second])));
  const out = computeMatchEvents(ctx([first, second, third], { messages: log }));
  assert.equal(out.length, 1);
  assert.match(out[0].text, /USA take the Cup lead, 2–1\./);
});

test("a burst of finished matches is ONE card, the matches inside are saved hidden so they never come back", () => {
  const e = [match("m1", "sat", A1, B1, "aaaaaaaaaaaaaaaaaa"), match("m2", "sat", A2, B2, "bbbbbbbbbbbbbbbbbb"), match("m3", "sat", pair("a5", "a6"), pair("b5", "b6"), "aaaaaaaaaaaaaaaaaa")];
  const out = computeMatchEvents(ctx(e, { expectedRounds: new Set(["sat", "sun"]) })); // Sunday still to come: not the Cup final yet
  assert.equal(out.filter((x) => x.kind === "match_result").length, 1);
  assert.equal(out.filter((x) => x.kind === "hidden_match_result").length, 3);
  assert.match(out[0].text, /Results are in:/);
  assert.match(out[0].text, /USA lead the Cup 2–1\. Saturday is in the books: USA 2, Europe 1\./); // the day finished with them: one card says both
  assert.equal(out.filter((x) => x.kind === "match_day").length, 0);
  // what planPosts saves, then the next check: nothing more, however many times it runs
  const rows = planPosts(out, { now: NOW, messages: [] });
  assert.equal(rows.filter((r) => !r.kind.startsWith("hidden_")).length, 1);
  const log = saved(rows);
  assert.deepEqual(computeMatchEvents(ctx(e, { messages: log, expectedRounds: new Set(["sat", "sun"]) })), []);
});

test("an old finished match (no score for hours) is never announced", () => {
  const e = [match("m1", "sat", A1, B1, "aaaaaaaaaaaaaaaaaa")];
  assert.deepEqual(computeMatchEvents(ctx(e, { lastScoreMs: new Map([["m1", NOW - 5 * 60 * MIN]]) })), []);
});

test("dormie: the leader is as many up as holes left, once per match", () => {
  const dormie = [match("m3", "sat", A1, B1, "aahhhhhhhhhhhhhh")]; // 2 up with 2 to play (after 16)
  assert.equal(dormie[0].result.holesPlayed, 16);
  const out = computeMatchEvents(ctx(dormie));
  assert.deepEqual(kinds(out), ["match_dormie"]);
  assert.match(out[0].text, /a1\/a2/);
  assert.match(out[0].text, /2 up/);
  assert.match(out[0].text, /2 to play/);
  assert.deepEqual(computeMatchEvents(ctx(dormie, { messages: saved(out) })), []);
});

test("all square with one to play", () => {
  const e = [match("m1", "sat", A1, B1, "abababababababab" + "h")]; // level after 17
  assert.equal(e[0].result.diff, 0);
  assert.equal(e[0].result.holesPlayed, 17);
  const out = computeMatchEvents(ctx(e));
  assert.deepEqual(kinds(out), ["match_last"]);
  assert.match(out[0].text, /a1\/a2/);
});

test("a comeback: 3 down, now level; announced once", () => {
  const e = [match("m1", "sat", A1, B1, "bbbaaa")]; // B was 3 up, all square after 6
  assert.equal(e[0].result.diff, 0);
  const out = computeMatchEvents(ctx(e));
  assert.deepEqual(kinds(out), ["match_comeback"]);
  assert.match(out[0].text, /a1\/a2/); // A was 3 down
});

test("live moments stay quiet when no score has come in for a while; results still announce", () => {
  const e = [match("m1", "sat", A1, B1, "aahhhhhhhhhhhhhh"), match("m2", "sat", A2, B2, "aaaaaaaaaaaaaaaaaa")];
  const out = computeMatchEvents(ctx(e, { lastScoreMs: new Map([["m1", NOW - 60 * MIN], ["m2", NOW - 60 * MIN]]) }));
  assert.deepEqual(kinds(out), ["match_result"]);
});

test("three live moments of one kind fold into one card", () => {
  const mk = (n) => match(`d${n}`, "sat", pair(`a${n}1`, `a${n}2`), pair(`b${n}1`, `b${n}2`), "aahhhhhhhhhhhhhh");
  const out = computeMatchEvents(ctx([mk(1), mk(2), mk(3)]));
  assert.equal(out.filter((x) => x.kind === "match_dormie").length, 1);
  assert.equal(out.filter((x) => x.kind === "hidden_match_dormie").length, 3);
  assert.match(out[0].text, /^Dormie watch:/);
});

test("a day's recap when every match that day is done and another day is still to come", () => {
  const sat = [match("m1", "sat", A1, B1, "aaaaaaaaaaaaaaaaaa"), match("m2", "sat", A2, B2, "hhhhhhhhhhhhhhhhhh")];
  const expectedRounds = new Set(["sat", "sun"]);
  // the day's last match finishing: the recap rides on that match's card (one card, not two)
  const out = computeMatchEvents(ctx(sat, { expectedRounds }));
  assert.equal(out.filter((x) => x.kind === "match_result").length, 1);
  assert.match(out[0].text, /Saturday is in the books: USA 1½, Europe ½\./);
  assert.equal(out.some((x) => x.kind === "match_cup_final"), false);
  // if the results were already announced, the recap stands on its own and names the Cup
  const log = saved(out.filter((x) => x.kind === "hidden_match_result" || x.kind === "match_result").map((x, i) => ({ ...x, dedupe: ["match_result", "g1", "sat", sat[i % 2].match.id] })));
  const alone = computeMatchEvents(ctx(sat, { expectedRounds, messages: log.slice(0, 2).map((m, i) => ({ ...m, dedupe_key: safeDedupeKey(["match_result", "g1", "sat", sat[i].match.id]) })) }));
  const day = alone.find((x) => x.kind === "match_day");
  assert.match(day.text, /Saturday is in the books: USA 1½, Europe ½\. USA lead the Cup 1½–½\./);
});

test("the Cup's final needs every day to have matches and every match done; then the winner, with the score", () => {
  const sat = [match("m1", "sat", A1, B1, "aaaaaaaaaaaaaaaaaa"), match("m2", "sat", A2, B2, "aaaaaaaaaaaaaaaaaa")];
  const sun = [match("m3", "sun", A1, B2, "bbbbbbbbbbbbbbbbbb")];
  // Sunday's foursomes exist but no matches were made: not over, even though Saturday is done
  const early = computeMatchEvents(ctx(sat, { expectedRounds: new Set(["sat", "sun"]) }));
  assert.equal(early.some((x) => x.kind === "match_cup_final"), false);
  // all matches in: final (and no separate day recap beside it)
  const out = computeMatchEvents(ctx([...sat, ...sun], { expectedRounds: new Set(["sat", "sun"]) }));
  const fin = out.find((x) => x.kind === "match_cup_final");
  assert.match(fin.text, /USA win the Ryder Cup, 2–1!/);
  assert.equal(out.some((x) => x.kind === "match_day"), false);
  // a tie is a tie
  const tied = computeMatchEvents(ctx([sat[0], match("m9", "sat", A2, B2, "bbbbbbbbbbbbbbbbbb")]));
  assert.match(tied.find((x) => x.kind === "match_cup_final").text, /all square at 1–1/);
});

test("a plain Match Play game gets result cards but no Cup line, day recap or final", () => {
  const game = { id: "g2", name: "Match Play", format: "match_play", config: {} };
  const e = [match("m1", "sat", [P("s", "Scott Johnstone")], [P("d", "Dan Rowe")], "aaaaaaaaaaaaaaaaaa", "singles")];
  const out = computeMatchEvents(ctx(e, { game }));
  assert.deepEqual(kinds(out), ["match_result"]);
  assert.match(out[0].text, /Scott J\. beat Dan R\. 18 UP|Scott J\./);
  assert.doesNotMatch(out[0].text, /Cup/);
});

test("with several games running, every card starts with the game's name", () => {
  const e = [match("m1", "sat", A1, B1, "aaaaaaaaaaaaaaaaaa")];
  assert.match(computeMatchEvents(ctx(e, { label: "Ryder Cup" }))[0].text, /^Ryder Cup: /);
});

test("aces and eagles are named for the player when nothing else announces them; one card each, once", () => {
  const e = [match("m1", "sat", A1, B1, "aaa")];
  const roundScores = new Map([["a1", { 1: 4, 4: 1 }], ["b1", { 2: 2 }]]);
  const scoreTimes = { "a1|4": NOW - MIN, "b1|2": NOW - MIN };
  const out = computeMatchEvents(ctx(e, { holeEvents: true, roundScores, scoreTimes }));
  assert.deepEqual(kinds(out).sort(), ["ace", "eagle"]);
  assert.match(out.find((x) => x.kind === "ace").text, /Pat A\. aced #4/);
  assert.deepEqual(computeMatchEvents(ctx(e, { holeEvents: true, roundScores, scoreTimes, messages: saved(out) })), []);
  assert.deepEqual(kinds(computeMatchEvents(ctx(e, { holeEvents: false, roundScores, scoreTimes }))), []);
});

test("a game that hasn't started, or has no matches, says nothing", () => {
  assert.deepEqual(computeMatchEvents(ctx([])), []);
  assert.deepEqual(computeMatchEvents(ctx([match("m1", "sat", A1, B1, "")])), []);
});
