import test from "node:test";
import assert from "node:assert/strict";
import { buildNewMatch, computeNassau, nassauSummary, parseHandicap, playOrder, betHoles } from "../src/lib/nassau.js";
import { STROKE_INDEX } from "../src/lib/course.js";

const single = (hA = 0, hB = 0, config = {}) => ({
  config: { perSide: 1, handicapMode: "gross", startHole: 1, ...config },
  players: [{ name: "Scott Jones", handicap: hA, side: "a" }, { name: "Dan Reed", handicap: hB, side: "b" }],
});
const four = (hs = [0, 0, 0, 0], config = {}) => ({
  config: { perSide: 2, handicapMode: "gross", startHole: 1, ...config },
  players: [
    { name: "Ann Able", handicap: hs[0], side: "a" },
    { name: "Bob Best", handicap: hs[1], side: "a" },
    { name: "Cy Cole", handicap: hs[2], side: "b" },
    { name: "Di Dunn", handicap: hs[3], side: "b" },
  ],
});
// scores for one player from a string of gross scores for holes 1..n, e.g. "4443" (a digit per hole)
const line = (s, order = playOrder(1)) => Object.fromEntries([...s].map((c, i) => [String(order[i]), Number(c)]));
const run = (match, scores) => computeNassau(match, { scores, STROKE_INDEX });
const bet = (r, key) => r.bets.find((b) => b.key === key);

test("nothing scored: every bet not started, next hole is 1", () => {
  const r = run(single(), {});
  assert.deepEqual(r.bets.map((b) => b.status), ["not_started", "not_started", "not_started"]);
  assert.equal(r.nextHole, 1);
  assert.equal(nassauSummary(r), "Not started");
  assert.equal(r.nameA, "Scott J.");
  assert.equal(r.nameB, "Dan R.");
});

test("a side's score alone isn't a hole: both sides must have scored", () => {
  const r = run(single(), { 0: line("44") });
  assert.equal(r.holes[0], null);
  assert.equal(bet(r, "front").status, "not_started");
  assert.equal(r.nextHole, 1);
});

test("live status after a few holes, on the front and the overall bet at once", () => {
  // Scott wins holes 1-3 (3 v 4)
  const r = run(single(), { 0: line("333"), 1: line("444") });
  assert.equal(bet(r, "front").text, "Scott J. 3 UP thru 3");
  assert.equal(bet(r, "overall").text, "Scott J. 3 UP thru 3");
  assert.equal(bet(r, "back").text, "Not started");
  assert.equal(r.nextHole, 4);
  assert.deepEqual(r.tally, { a: 2, b: 0, square: 0, final: false });
  assert.equal(nassauSummary(r), "Scott J. 2 – 0 Dan R.");
});

test("all square, and halved holes don't move the match", () => {
  const r = run(single(), { 0: line("4444"), 1: line("4444") });
  assert.equal(bet(r, "front").text, "All square thru 4");
  assert.equal(r.tally.square, 2);
});

test("dormie: two up with two to play on the nine", () => {
  // Scott wins 1 and 2, then five halved holes: 2 UP thru 7, two left
  const r = run(single(), { 0: line("3344444"), 1: line("4444444") });
  assert.equal(bet(r, "front").text, "Scott J. 2 UP thru 7 (dormie)");
  assert.equal(bet(r, "overall").text, "Scott J. 2 UP thru 7"); // 11 left on the 18, not dormie
});

test("a nine is closed out early, like a match: 5&4, and later holes don't change it", () => {
  const r = run(single(), { 0: line("33333" + "9999"), 1: line("44444" + "4444") });
  const front = bet(r, "front");
  assert.equal(front.status, "final");
  assert.equal(front.text, "Scott J. wins 5&4");
  assert.equal(front.winner, "a");
  assert.equal(front.played, 5); // holes 6-9 (Scott 9s) are not counted in a bet already won
  // ...but the overall bet is still live, and it counts every hole
  assert.equal(bet(r, "overall").status, "in_progress");
  assert.equal(bet(r, "overall").diff, 1); // 5 up, then four holes lost to Dan's 4 v 9
});

test("a full round: front to Scott, back to Dan, overall halved = the Nassau is tied", () => {
  const scott = line("334444444" + "444444444");
  const dan = line("444444444" + "334444444", playOrder(1));
  const r = run(single(), { 0: scott, 1: dan });
  assert.deepEqual(r.bets.map((b) => b.text), ["Scott J. wins 2&1", "Dan R. wins 2&1", "Halved"]);
  assert.equal(r.tally.final, true);
  assert.deepEqual([r.tally.a, r.tally.b, r.tally.square], [1, 1, 1]);
  assert.equal(nassauSummary(r), "Nassau tied 1–1");
  assert.equal(r.nextHole, null);
});

test("winning two of three wins the Nassau", () => {
  // Scott wins 1-9 by a hole, ties the back, so wins front and overall
  const scott = line("3" + "44444444" + "444444444");
  const dan = line("4" + "44444444" + "444444444");
  const r = run(single(), { 0: scott, 1: dan });
  assert.deepEqual(r.bets.map((b) => b.text), ["Scott J. wins 1 UP", "Halved", "Scott J. wins 1 UP"]);
  assert.equal(nassauSummary(r), "Scott J. wins the Nassau 2–0");
});

test("handicaps: strokes off the lowest, falling on the hardest holes by stroke index", () => {
  const r = run(single(0, 9, { handicapMode: "off_lowest" }), {});
  // Dan gets 9 strokes: the nine holes with stroke index 1-9 (3, 5, 6, 7, 10, 11, 14, 16, 18 on this course)
  const holesWithStroke = r.strokes.map((s, i) => (s[1] === 1 ? i + 1 : null)).filter(Boolean);
  assert.deepEqual(holesWithStroke, [3, 5, 6, 7, 10, 11, 14, 16, 18]);
  assert.ok(r.strokes.every((s) => s[0] === 0)); // the lowest plays to scratch
  // same gross on hole 3: Dan's net is lower, so Dan wins the hole
  const played = run(single(0, 9, { handicapMode: "off_lowest" }), { 0: line("44" + "4"), 1: line("44" + "4") });
  assert.deepEqual(played.holes.slice(0, 3).map((h) => h.result), ["h", "h", "b"]);
  assert.equal(STROKE_INDEX[2], 4);
});

test("no handicaps: gross, nobody gets a stroke", () => {
  const r = run(single(0, 30), {});
  assert.ok(r.strokes.every((s) => s.every((x) => x === 0)));
});

test("a plus handicap: the plus player is the lowest, so the other player gets the difference", () => {
  const r = run(single(-2, 0, { handicapMode: "off_lowest" }), {});
  assert.equal(r.strokes.filter((s) => s[1] === 1).length, 2);
  assert.ok(r.strokes.every((s) => s[0] === 0));
});

test("four-ball: the better net on a side counts; one partner picking up is fine", () => {
  // hole 1: Ann 5 / Bob 4 (best 4) v Cy 4 / Di 6 (best 4): halved. hole 2: Ann 3, Bob picks up (blank) v Cy 4 / Di 4: Ann's side wins
  const r = run(four(), { 0: line("53"), 1: { 1: 4 }, 2: line("44"), 3: line("64") });
  assert.deepEqual(r.holes.slice(0, 2).map((h) => h.result), ["h", "a"]);
  assert.equal(r.nameA, "Ann A. / Bob B.");
  assert.equal(r.nameB, "Cy C. / Di D.");
  assert.equal(bet(r, "front").text, "Ann A. / Bob B. 1 UP thru 2");
});

test("four-ball handicaps are strokes off the lowest of all four", () => {
  const r = run(four([5, 10, 2, 8], { handicapMode: "off_lowest" }), {});
  const total = (i) => r.strokes.reduce((n, s) => n + s[i], 0);
  assert.deepEqual([total(0), total(1), total(2), total(3)], [3, 8, 0, 6]);
});

test("starting on the back nine: the overall bet runs 10..18 then 1..9, and the next hole follows", () => {
  const cfg = { startHole: 10 };
  assert.deepEqual(playOrder(10).slice(0, 3), [10, 11, 12]);
  assert.deepEqual(betHoles("overall", 10).slice(8, 11), [18, 1, 2]);
  assert.deepEqual(betHoles("front", 10), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const r = run(single(0, 0, cfg), { 0: { 10: 3, 11: 4 }, 1: { 10: 4, 11: 4 } });
  assert.equal(bet(r, "overall").text, "Scott J. 1 UP thru 2");
  assert.equal(bet(r, "back").text, "Scott J. 1 UP thru 2");
  assert.equal(bet(r, "front").status, "not_started");
  assert.equal(r.nextHole, 12);
  assert.equal(run(single(0, 0, cfg), {}).nextHole, 10);
});

test("a hole left half-entered is the next hole to fill in", () => {
  const r = run(single(), { 0: line("444"), 1: line("44") });
  assert.equal(r.nextHole, 3);
  assert.equal(bet(r, "front").played, 2);
});

test("parseHandicap: whole numbers, plus handicaps typed with a +, nothing else", () => {
  assert.equal(parseHandicap("8"), 8);
  assert.equal(parseHandicap(" 12 "), 12);
  assert.equal(parseHandicap("0"), 0);
  assert.equal(parseHandicap("+2"), -2);
  assert.equal(parseHandicap("+ 3"), -3);
  assert.equal(parseHandicap("-1"), -1);
  assert.equal(parseHandicap(7), 7);
  for (const bad of ["", " ", "abc", "8.5", "60", "-11", "+11", null, undefined, 54.5, "1e1"]) assert.equal(parseHandicap(bad), null, String(bad));
  assert.equal(parseHandicap("54"), 54);
});


test("new match form: a good 1 v 1 and a good 2 v 2", () => {
  const one = buildNewMatch({ perSide: 1, rows: [{ name: "Scott Jones ", hcp: "8" }, { name: "Dan  Reed", hcp: "+2" }, { name: "ignored", hcp: "" }], handicapMode: "off_lowest", startHole: 1 });
  assert.equal(one.error, undefined);
  assert.deepEqual(one.players, [{ name: "Scott Jones", handicap: 8, side: "a" }, { name: "Dan Reed", handicap: -2, side: "b" }]);
  assert.deepEqual(one.config, { format: "nassau", perSide: 1, handicapMode: "off_lowest", startHole: 1 });
  assert.equal(one.title, "Scott J. v Dan R.");
  const two = buildNewMatch({ perSide: 2, rows: [0, 1, 2, 3].map((i) => ({ name: `P${i}`, hcp: String(i) })), handicapMode: "off_lowest", startHole: 10 });
  assert.deepEqual(two.players.map((p) => p.side), ["a", "a", "b", "b"]);
  assert.equal(two.config.startHole, 10);
  assert.equal(two.title, "P0 / P1 v P2 / P3");
});

test("new match form: says what is missing, and where", () => {
  const rows = [{ name: "A", hcp: "1" }, { name: "B", hcp: "2" }, { name: "C", hcp: "3" }, { name: "", hcp: "4" }];
  assert.deepEqual(buildNewMatch({ perSide: 2, rows, handicapMode: "off_lowest" }), { error: "Add a name for player 4.", field: 3 });
  assert.equal(buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest" }).error, undefined); // only the first two count in 1 v 1
  const noHcp = buildNewMatch({ perSide: 1, rows: [{ name: "Scott", hcp: "" }, { name: "Dan", hcp: "5" }], handicapMode: "off_lowest" });
  assert.match(noHcp.error, /What is Scott's handicap\?/);
  assert.equal(noHcp.field, 0);
  assert.match(buildNewMatch({ perSide: 1, rows: [{ name: "Scott", hcp: "5" }, { name: "Dan", hcp: "99" }], handicapMode: "off_lowest" }).error, /What is Dan's handicap/);
  assert.match(buildNewMatch({ perSide: 1, rows: [{ name: "x".repeat(31), hcp: "5" }, { name: "Dan", hcp: "5" }], handicapMode: "off_lowest" }).error, /too long/);
});

test("new match form: two players with the same name are refused", () => {
  const r = buildNewMatch({ perSide: 1, rows: [{ name: "Dan", hcp: "5" }, { name: "dan", hcp: "9" }], handicapMode: "off_lowest" });
  assert.match(r.error, /both called "dan"/);
  assert.equal(r.field, 1);
});

test("new match form: no handicaps means handicap boxes can be empty", () => {
  const r = buildNewMatch({ perSide: 1, rows: [{ name: "Scott", hcp: "" }, { name: "Dan", hcp: "abc" }], handicapMode: "gross", startHole: 5 });
  assert.equal(r.error, undefined);
  assert.deepEqual(r.players.map((p) => p.handicap), [0, 0]);
  assert.equal(r.config.handicapMode, "gross");
  assert.equal(r.config.startHole, 1); // only hole 1 or hole 10
});
