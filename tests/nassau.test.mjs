import test from "node:test";
import assert from "node:assert/strict";
import { buildNewMatch, moneySummary, parseValue, computeNassau, nassauSummary, parseHandicap, playOrder, betHoles, dollars } from "../src/lib/nassau.js";
import { PARS, STROKE_INDEX, hole18Name, parsFor } from "../src/lib/course.js";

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
const run = (match, scores) => computeNassau(match, { scores, STROKE_INDEX, PARS });
const bet = (r, key) => r.bets.find((b) => b.key === key);

test("nothing scored: every bet not started, next hole is 1", () => {
  const r = run(single(), {});
  assert.deepEqual(r.bets.map((b) => b.status), ["not_started", "not_started", "not_started"]);
  assert.equal(r.nextHole, 1);
  assert.equal(nassauSummary(r), "Bets not started");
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
  assert.equal(nassauSummary(r), "Scott J. leads 2–0 in bets");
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
  assert.equal(nassauSummary(r), "Bets finish tied 1–1");
  assert.equal(r.nextHole, null);
});

test("winning two of three wins the Nassau", () => {
  // Scott wins 1-9 by a hole, ties the back, so wins front and overall
  const scott = line("3" + "44444444" + "444444444");
  const dan = line("4" + "44444444" + "444444444");
  const r = run(single(), { 0: scott, 1: dan });
  assert.deepEqual(r.bets.map((b) => b.text), ["Scott J. wins 1 UP", "Halved", "Scott J. wins 1 UP"]);
  assert.equal(nassauSummary(r), "Scott J. wins 2–0 in bets");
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
  assert.deepEqual(one.config, { format: "nassau", perSide: 1, handicapMode: "off_lowest", startHole: 1, presses: "off", pressOverall: false, pressHalf: true, hole18: "lower" });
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

// ---------------------------------------------------------------- presses

const withPresses = (m, mode, stored) => ({ ...m, config: { ...m.config, presses: mode }, presses: stored });
const ids = (r) => r.bets.map((b) => b.id);
const byId = (r, id) => r.bets.find((b) => b.id === id);
// Scott's and Dan's gross for holes 1..n from a string of "who wins": s = Scott 3 v 4, d = Dan 3 v 4, h = halved 4 v 4
const holesFrom = (s) => ({
  0: Object.fromEntries([...s].map((c, i) => [String(i + 1), c === "s" ? 3 : 4])),
  1: Object.fromEntries([...s].map((c, i) => [String(i + 1), c === "d" ? 3 : 4])),
});

test("presses off (the default): nothing is added, whatever the scores", () => {
  const r = run(single(), holesFrom("sshh"));
  assert.deepEqual(ids(r), ["front", "back", "overall"]);
  assert.equal(r.pressMode, "off");
  assert.equal(r.pressCount, 0);
  assert.ok(r.bets.every((b) => b.canPress === null && !b.removable));
});

test("auto-press: the first time a side goes 2 down, a press starts on the next hole", () => {
  const r = run(withPresses(single(), "auto"), holesFrom("ss")); // Scott wins holes 1 and 2
  assert.deepEqual(ids(r), ["front", "front@3", "back", "overall", "overall@3"]);
  const press = byId(r, "front@3");
  assert.equal(press.label, "Front 9 press from hole 3");
  assert.equal(press.status, "not_started");
  assert.equal(press.by, "b"); // Dan is the side that's behind, so his press
  assert.equal(press.auto, true);
  assert.deepEqual(press.order, [3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(byId(r, "overall@3").order.slice(0, 3), [3, 4, 5]);
  assert.equal(byId(r, "overall@3").order.length, 16);
  assert.equal(r.pressCount, 0); // nothing played in them yet
});

test("auto-press plays like any bet, and can press again (a press of a press)", () => {
  // Scott wins 1, 2 (2 up: press from 3). Dan wins 3, 4 in the press (Dan 2 up in it: press from 5 of the press)
  const r = run(withPresses(single(), "auto"), holesFrom("ssdd"));
  assert.equal(byId(r, "front@3").text, "Dan R. 2 UP thru 2");
  assert.ok(ids(r).includes("front@3@5"));
  assert.equal(byId(r, "front@3@5").label, "Front 9 press 2 from hole 5");
  assert.equal(byId(r, "front@3@5").depth, 2);
  assert.equal(bet(r, "front").text, "All square thru 4");
  assert.equal(r.pressCount, 2); // the front press and the overall press (both from 3) have holes played; the one from 5 hasn't
});

test("auto-press happens once per bet, however the margin moves afterwards", () => {
  // 2 up (press), 3 up, back to 2 up, 1 up, 2 up again: still one press from the front bet
  const r = run(withPresses(single(), "auto"), holesFrom("sssdds" + "s"));
  assert.equal(ids(r).filter((i) => /^front@\d+$/.test(i)).length, 1);
});

test("auto-press when the same hole closes the bet out: the press is still on for the hole that is left", () => {
  // 1-6 halved, Scott wins 7 and 8: 2 up with 1 to play = won 2&1, but Dan still gets a one-hole press on 9
  const r = run(withPresses(single(), "auto"), holesFrom("hhhhhhss"));
  assert.equal(bet(r, "front").text, "Scott J. wins 2&1");
  assert.deepEqual(byId(r, "front@9").order, [9]);
});

test("no auto-press when 2 down is reached on the last hole of the bet", () => {
  // 1 up after 8 holes, wins the 9th: front is 2 up on its last hole, nothing left to press. The overall bet still presses from 10.
  const r = run(withPresses(single(), "auto"), holesFrom("shhhhhhhs"));
  assert.ok(!ids(r).some((i) => i.startsWith("front@")));
  assert.ok(ids(r).includes("overall@10"));
});

test("manual presses: the side that's behind may press from the next hole", () => {
  const m = withPresses(single(), "manual", []);
  // not started, all square: nobody can press
  assert.ok(run(m, {}).bets.every((b) => b.canPress === null));
  const r = run(m, holesFrom("ssh")); // Scott 2 up thru 3
  assert.deepEqual(bet(r, "front").canPress, { id: "front@4", of: "front", from: 4, by: "b" });
  assert.deepEqual(bet(r, "overall").canPress, { id: "overall@4", of: "overall", from: 4, by: "b" });
  assert.equal(bet(r, "back").canPress, null); // not started
  // all square: nobody is behind
  assert.equal(bet(run(m, holesFrom("sd")), "front").canPress, null);
  // a won bet can't be pressed
  assert.equal(bet(run(m, holesFrom("ssssss")), "front").canPress, null);
  // other modes show no button
  assert.equal(bet(run(withPresses(single(), "auto"), holesFrom("sh")), "front").canPress, null);
});

test("auto also offers a hand press, but only going into a bet's last hole", () => {
  const m = withPresses(single(), "auto");
  // 1 down with two holes left on the front: no button yet
  assert.equal(bet(run(m, holesFrom("shhhhhh")), "front").canPress, null);
  // 1 down going to the 9th: auto never fired, so the side behind can call it
  const at9 = run(m, holesFrom("shhhhhhh"));
  assert.deepEqual(bet(at9, "front").canPress, { id: "front@9", of: "front", from: 9, by: "b" });
  assert.equal(bet(at9, "overall").canPress, null); // the overall's last hole is the 18th
  // all square going to the 9th: nobody is behind
  assert.equal(bet(run(m, holesFrom("hhhhhhhh")), "front").canPress, null);
  // going to the 18th: the back nine and the overall
  const at18 = run(m, holesFrom("hhhhhhhhhshhhhhhh"));
  assert.equal(bet(at18, "back").canPress.from, 18);
  assert.equal(bet(at18, "overall").canPress.from, 18);
  // once saved it is a one-hole bet that can be cancelled until it's played
  const saved = withPresses(single(), "auto", [{ id: "front@9", of: "front", from: 9, by: "b" }]);
  const r = run(saved, holesFrom("shhhhhhh"));
  assert.deepEqual(byId(r, "front@9").order, [9]);
  assert.equal(byId(r, "front@9").auto, false);
  assert.equal(byId(r, "front@9").removable, true);
  assert.equal(bet(r, "front").canPress, null);
  assert.equal(byId(run(saved, holesFrom("shhhhhhhd")), "front@9").text, "Dan R. wins 1 UP");
});

test("auto, starting on 10: the hand press follows each bet's last hole", () => {
  const m = withPresses(single(0, 0, { startHole: 10 }), "auto");
  const sc = (n) => ({ 0: Object.fromEntries(playOrder(10).slice(0, n).map((h, i) => [String(h), i === 0 ? 3 : 4])), 1: Object.fromEntries(playOrder(10).slice(0, n).map((h) => [String(h), 4])) });
  assert.equal(bet(run(m, sc(8)), "back").canPress.from, 18); // the back nine is played first
});

test("manual presses are read from the saved list, play like any bet and are cancellable only while empty", () => {
  const press = { id: "front@4", of: "front", from: 4, by: "b" };
  const m = withPresses(single(), "manual", [press]);
  let r = run(m, holesFrom("ssh")); // press is saved but hole 4 not played
  assert.deepEqual(ids(r), ["front", "front@4", "back", "overall"]);
  assert.equal(byId(r, "front@4").status, "not_started");
  assert.equal(byId(r, "front@4").removable, true);
  assert.equal(byId(r, "front@4").auto, false);
  assert.equal(bet(r, "front").canPress, null); // it already has a press from hole 4
  r = run(m, holesFrom("sshd")); // Dan wins hole 4
  assert.equal(byId(r, "front@4").text, "Dan R. 1 UP thru 1");
  assert.equal(byId(r, "front@4").removable, false); // played in, can't be cancelled
  assert.equal(r.pressCount, 1);
  // pressing the press
  const r2 = run(m, holesFrom("sshd"));
  assert.deepEqual(byId(r2, "front@4").canPress, { id: "front@4@5", of: "front@4", from: 5, by: "a" });
  const again = { id: "front@4@5", of: "front@4", from: 5, by: "a" };
  const r3 = run(withPresses(single(), "manual", [press, again]), holesFrom("sshd"));
  assert.deepEqual(ids(r3), ["front", "front@4", "front@4@5", "back", "overall"]);
  assert.equal(byId(r3, "front@4").removable, false); // has a press of its own
  assert.equal(byId(r3, "front@4@5").removable, true);
});

test("a saved press whose bet or hole doesn't exist is ignored", () => {
  const r = run(withPresses(single(), "manual", [{ id: "nine@3", of: "nine", from: 3, by: "a" }, { id: "front@12", of: "front", from: 12, by: "a" }, { id: "x" }, null]), holesFrom("ss"));
  assert.deepEqual(ids(r), ["front", "back", "overall"]);
});

test("presses count in the tally and the summary", () => {
  const press = { id: "front@3", of: "front", from: 3, by: "b" };
  const m = withPresses(single(), "manual", [press]);
  // Scott wins holes 1 and 2, Dan wins hole 3: Scott is 1 up on the front and overall, Dan is 1 up in the press
  const r = run(m, holesFrom("ssd"));
  assert.equal(byId(r, "front@3").text, "Dan R. 1 UP thru 1");
  assert.deepEqual([r.tally.a, r.tally.b, r.tally.square], [2, 1, 0]); // front and overall to Scott, the press to Dan
  assert.equal(nassauSummary(r), "Scott J. leads 2–1 in bets");
  // a press closes out like any bet: Dan wins holes 3-6, so the press is won 4&3, the front bet is level, the overall is Dan's
  const closed = run(m, holesFrom("ssdddd"));
  assert.equal(byId(closed, "front@3").text, "Dan R. wins 4&3");
  assert.equal(bet(closed, "front").text, "Dan R. 2 UP thru 6");
});

test("a match isn't complete while a press is still to be played", () => {
  const press = { id: "overall@17", of: "overall", from: 17, by: "b" };
  const full = holesFrom("h".repeat(16));
  const m = withPresses(single(), "manual", [press]);
  assert.equal(run(m, full).tally.final, false);
  assert.equal(run(withPresses(single(), "off"), holesFrom("h".repeat(18))).tally.final, true);
  const done = run(m, holesFrom("h".repeat(18)));
  assert.equal(byId(done, "overall@17").text, "Halved");
  assert.equal(done.tally.final, true);
});

test("starting on 10: a press on the overall bet runs round through the front nine", () => {
  const m = withPresses(single(0, 0, { startHole: 10 }), "auto");
  const sc = (n) => ({ 0: Object.fromEntries(Array.from({ length: n }, (_, i) => [String(playOrder(10)[i]), i < 2 ? 3 : 4])), 1: Object.fromEntries(Array.from({ length: n }, (_, i) => [String(playOrder(10)[i]), 4])) });
  const r = run(m, sc(2)); // Scott wins holes 10 and 11
  assert.deepEqual(byId(r, "overall@12").order.slice(0, 3), [12, 13, 14]);
  assert.equal(byId(r, "overall@12").order.length, 16);
  assert.deepEqual(byId(r, "back@12").order, [12, 13, 14, 15, 16, 17, 18]);
});

test("new match form carries the press choice", () => {
  const rows = [{ name: "Scott", hcp: "5" }, { name: "Dan", hcp: "9" }];
  assert.equal(buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest", presses: "manual" }).config.presses, "manual");
  assert.equal(buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest", presses: "auto" }).config.presses, "auto");
  assert.equal(buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest", presses: "bananas" }).config.presses, "off");
  assert.equal(buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest" }).config.presses, "off");
});

// ---------------------------------------------------------------- birdie bet

const withBirdies = (m) => ({ ...m, config: { ...m.config, birdies: true } });
// gross scores at par on every hole 1..n, with the changes given: { hole: +/- strokes }
const atPar = (n, changes = {}) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1), PARS[i] + (changes[i + 1] || 0)]));

test("no birdie bet unless it was chosen", () => {
  const r = run(single(), { 0: atPar(3, { 1: -1 }), 1: atPar(3) });
  assert.equal(r.birdies, null);
});

test("birdie bet: counts gross birdies, names the holes, and counts in the tally", () => {
  const m = withBirdies(single());
  assert.equal(run(m, {}).birdies.text, "Not started");
  assert.equal(nassauSummary(run(m, {})), "Bets not started");
  assert.equal(run(m, { 0: atPar(3), 1: atPar(3) }).birdies.text, "No birdies yet");
  const r = run(m, { 0: atPar(5, { 1: -1, 4: -1 }), 1: atPar(5, { 2: -1 }) });
  assert.equal(r.birdies.text, "Scott J. leads 2–1");
  assert.deepEqual(r.birdies.made.map((x) => [x.name, x.holes]), [["Scott J.", [1, 4]], ["Dan R.", [2]]]);
  // front and overall are led by Scott (two holes to one), plus the birdie bet
  assert.deepEqual([r.tally.a, r.tally.b], [3, 0]);
  assert.equal(run(m, { 0: atPar(5, { 1: -1 }), 1: atPar(5, { 2: -1 }) }).birdies.text, "Tied 1–1");
});

test("birdie bet is gross: a handicap stroke never makes a birdie", () => {
  // Dan has 9 strokes, one of them on hole 3: a par there is a net birdie but not a birdie
  const m = withBirdies(single(0, 9, { handicapMode: "off_lowest" }));
  const r = run(m, { 0: atPar(3), 1: atPar(3) });
  assert.equal(r.strokes[2][1], 1);
  assert.deepEqual([r.birdies.a, r.birdies.b], [0, 0]);
});

test("birdie bet: an eagle counts as one, and bogeys count for nothing", () => {
  const r = run(withBirdies(single()), { 0: atPar(4, { 1: -2, 2: 1 }), 1: atPar(4, { 3: -1, 4: -1 }) });
  assert.deepEqual([r.birdies.a, r.birdies.b], [1, 2]);
  assert.equal(r.birdies.text, "Dan R. leads 2–1");
});

test("birdie bet in four-ball: every player's birdie counts, even two on one hole", () => {
  const m = withBirdies(four());
  const r = run(m, { 0: atPar(2, { 1: -1 }), 1: atPar(2, { 1: -1 }), 2: atPar(2, { 2: -1 }), 3: atPar(2) });
  assert.deepEqual([r.birdies.a, r.birdies.b], [2, 1]);
  assert.equal(r.birdies.text, "Ann A. / Bob B. leads 2–1");
});

test("birdie bet is settled only when all 18 holes are in", () => {
  const m = withBirdies(single());
  // Scott birdies the first ten: every Nassau bet is decided, but the birdie bet isn't until hole 18
  const ten = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, -1]));
  const part = run(m, { 0: atPar(15, ten), 1: atPar(15) });
  assert.equal(part.birdies.status, "in_progress");
  assert.equal(part.tally.final, false);
  const done = run(m, { 0: atPar(18, ten), 1: atPar(18) });
  assert.equal(done.birdies.text, "Scott J. wins 10–0");
  assert.equal(done.tally.final, true);
  assert.equal(run(m, { 0: atPar(18), 1: atPar(18) }).birdies.text, "Halved, no birdies");
  assert.equal(run(m, { 0: atPar(18, { 3: -1 }), 1: atPar(18, { 5: -1 }) }).birdies.text, "Halved 1–1");
});

test("new match form carries the birdie choice", () => {
  const rows = [{ name: "Scott", hcp: "5" }, { name: "Dan", hcp: "9" }];
  assert.equal(buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest", birdies: true }).config.birdies, true);
  assert.equal("birdies" in buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest", birdies: false }).config, false);
});

// ---------------------------------------------------------------- bet values

const worth = (m, values, extra = {}) => ({ ...m, config: { ...m.config, values, ...extra } });

test("no values, no money line", () => {
  const r = run(single(), holesFrom("sss"));
  assert.equal(r.money, null);
  assert.equal(moneySummary(r), "");
});

test("money follows who leads each bet, with different amounts per bet", () => {
  const m = worth(single(), { front: 5, back: 5, overall: 10 });
  assert.equal(moneySummary(run(m, {})), "Money is even right now");
  const r = run(m, holesFrom("ss"));
  assert.equal(r.money.now, 15); // Scott leads front (5) and overall (10)
  assert.equal(r.money.settled, 0);
  assert.equal(moneySummary(r), "Scott J. up $15 right now");
  assert.deepEqual(r.bets.map((b) => b.value), [5, 5, 10]);
});

test("at the end it says who owes whom", () => {
  // front to Scott, back to Dan, overall halved
  const scores = { 0: line("334444444" + "444444444"), 1: line("444444444" + "334444444") };
  assert.equal(moneySummary(run(worth(single(), { front: 10, back: 5, overall: 20 }), scores)), "Dan R. owes Scott J. $5");
  assert.equal(moneySummary(run(worth(single(), { front: 5, back: 10 }), scores)), "Scott J. owes Dan R. $5");
  assert.equal(moneySummary(run(worth(single(), { front: 5, back: 5 }), scores)), "All even: nobody pays");
});

test("a match started before half presses: a press is worth the same as the bet it came from", () => {
  const r = run(worth(single(), { front: 5, overall: 20 }, { presses: "auto" }), holesFrom("ssdd"));
  assert.equal(byId(r, "front@3").value, 5);
  assert.equal(byId(r, "front@3@5").value, 5);
  assert.equal(byId(r, "overall@3").value, 20);
  assert.equal(bet(r, "back").value, 0);
  // front all square, front press to Dan (-5), overall all square, overall press to Dan (-20)
  assert.equal(r.money.now, -25);
});

test("the birdie bet has its own value and joins the money", () => {
  const m = worth(withBirdies(single()), { front: 5, birdies: 7 });
  const r = run(m, { 0: atPar(2), 1: atPar(2, { 1: -1 }) });
  assert.equal(r.birdies.value, 7);
  assert.equal(r.money.now, -12);
  // only the birdie bet has a value
  assert.equal(run(worth(withBirdies(single()), { birdies: 7 }), { 0: atPar(2, { 1: -1 }), 1: atPar(2) }).money.now, 7);
});

test("four-ball money is per player", () => {
  const r = run(worth(four(), { front: 5 }), { 0: line("33"), 1: line("44"), 2: line("44"), 3: line("44") });
  assert.equal(moneySummary(r), "Ann A. / Bob B. up $5 each right now");
});

test("parseValue and the new-match form's bet values", () => {
  assert.deepEqual(["", "0", "5", "$10", " 25 "].map(parseValue), [0, 0, 5, 10, 25]);
  for (const bad of ["-5", "5.50", "abc", "12345", "1e3"]) assert.equal(parseValue(bad), null, bad);
  const rows = [{ name: "Scott", hcp: "5" }, { name: "Dan", hcp: "9" }];
  const form = (extra) => buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest", ...extra });
  assert.deepEqual(form({ values: { front: "5", back: "", overall: "10", birdies: "3" } }).config.values, { front: 5, overall: 10 }); // no birdie bet, so no birdie value
  assert.deepEqual(form({ birdies: true, values: { birdies: "3" } }).config.values, { birdies: 3 });
  assert.equal("values" in form({ values: { front: "", back: "0" } }).config, false);
  assert.match(form({ values: { front: "lots" } }).error, /whole dollar amount/);
});

// ---------------------------------------------------------------- new-match rules: no Overall presses, every birdie pays

test("pressOverall false: only the front and back can be pressed, by hand or automatically", () => {
  const auto = single(0, 0, { presses: "auto", pressOverall: false });
  const r = run(auto, holesFrom("ss"));
  assert.deepEqual(r.bets.filter((b) => b.isPress).map((b) => b.rootKey), ["front"]);

  const manual = run(single(0, 0, { presses: "manual", pressOverall: false }), holesFrom("s"));
  assert.ok(manual.bets.find((b) => b.id === "front").canPress);
  assert.equal(manual.bets.find((b) => b.id === "overall").canPress, null);

  // a match started before this rule keeps its Overall presses
  const old = run(single(0, 0, { presses: "auto" }), holesFrom("ss"));
  assert.deepEqual(old.bets.filter((b) => b.isPress).map((b) => b.rootKey), ["front", "overall"]);
});

test("birdieEach: every birdie pays its value, the sides net out, and it stays out of the bet count", () => {
  const m = worth(withBirdies(single(0, 0, { birdieEach: true })), { birdies: 2 });
  const r = run(m, { 0: atPar(5, { 1: -1, 2: -1, 3: -1 }), 1: atPar(5, { 4: -1 }) });
  assert.deepEqual([r.birdies.a, r.birdies.b], [3, 1]);
  assert.equal(r.birdies.text, "Scott J. 3 – 1 Dan R.");
  assert.equal(r.money.now, 4);
  assert.deepEqual([r.tally.a + r.tally.b + r.tally.square], [2]); // front and overall only

  // every match bet is over with two holes to play, but birdies can still be made, so the money isn't final
  const early = run(worth(withBirdies(single(0, 0, { birdieEach: true, startHole: 1 })), { birdies: 2 }), { 0: atPar(16, Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, -1]))), 1: atPar(16) });
  assert.equal(early.tally.final, true);
  assert.equal(early.money.final, false);
  assert.equal(early.money.now, 32);
});

test("new matches use the new rules", () => {
  const rows = [{ name: "Scott", hcp: "5" }, { name: "Dan", hcp: "9" }];
  const c = buildNewMatch({ perSide: 1, rows, handicapMode: "off_lowest", presses: "auto", birdies: true, values: { birdies: "2" } }).config;
  assert.equal(c.pressOverall, false);
  assert.equal(c.birdieEach, true);
  assert.deepEqual(c.values, { birdies: 2 });
});

test("a press is worth half the bet it came from, a press of a press too", () => {
  const m = worth(single(), { front: 10, back: 10, overall: 20 }, { presses: "auto", pressHalf: true, pressOverall: false });
  const r = run(m, holesFrom("ssdd"));
  assert.equal(byId(r, "front@3").value, 5);
  assert.equal(byId(r, "front@3@5").value, 5); // half the front bet again, not half of the press
  assert.equal(bet(r, "front").value, 10);
  assert.equal(bet(r, "front").pressValue, 5);
  assert.equal(r.money.now, -5); // front all square, its press to Dan, overall all square
  assert.equal(moneySummary(r), "Dan R. up $5 right now");
  const odd = run(worth(single(), { front: 5 }, { presses: "auto", pressHalf: true }), holesFrom("ssdd"));
  assert.equal(byId(odd, "front@3").value, 2.5);
  assert.equal(moneySummary(odd), "Dan R. up $2.50 right now");
});

test("the line at the top says when the bets are level", () => {
  const level = (n, final = false) => nassauSummary({ tally: { a: n, b: n, final }, nameA: "A", nameB: "B", bets: [{ status: "live" }] });
  assert.equal(level(0), "Bets all square");
  assert.equal(level(2), "Bets tied 2–2");
  assert.equal(nassauSummary({ tally: { a: 1, b: 3, final: false }, nameA: "A", nameB: "B", bets: [{ status: "live" }] }), "B leads 3–1 in bets");
});

test("the 18th: the Lower is a par 4 and the Upper a par 5; nothing chosen is the Upper", () => {
  assert.equal(parsFor("lower")[17], 4);
  assert.equal(parsFor("upper")[17], 5);
  assert.equal(parsFor(undefined), PARS); // matches and events from before the choice keep the par 5
  assert.equal(parsFor("lower").reduce((a, b) => a + b, 0), 71);
  assert.deepEqual(parsFor("lower").slice(0, 17), PARS.slice(0, 17));
  assert.equal(hole18Name("lower"), "Lower");
  assert.equal(hole18Name(undefined), "Upper");
  const form = (hole18) => buildNewMatch({ perSide: 1, rows: [{ name: "A", hcp: "0" }, { name: "B", hcp: "0" }], hole18 }).config.hole18;
  assert.deepEqual([form(undefined), form("lower"), form("upper")], ["lower", "lower", "upper"]);
});

test("amounts show cents only when there are some", () => {
  assert.equal(dollars(5), "$5");
  assert.equal(dollars(2.5), "$2.50");
});
