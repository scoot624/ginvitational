import test from "node:test";
import assert from "node:assert/strict";
import { matchNames, matchesFromFoursomes } from "../src/lib/ryderTools.js";

const mk = (id, name, handicap) => ({ id, name, handicap });
const players = [mk("p1", "Ann Able", 4), mk("p2", "Bob Best", 10), mk("p3", "Cy Cole", 14), mk("p4", "Di Dunn", 20), mk("p5", "Eli Ellis", 8), mk("p6", "Fay Fox", 12), mk("p7", "Gus Gray", 16), mk("p8", "Hal Hart", 24), mk("p9", "Ian Hart", 6)];
const sideOf = new Map([["p1", "a"], ["p3", "a"], ["p6", "a"], ["p8", "a"], ["p2", "b"], ["p4", "b"], ["p5", "b"], ["p7", "b"]]);
const F = (id, name, round, tee) => ({ id, group_name: name, round_id: round, tee_time: tee });
const inF = (fid, ...pids) => pids.map((player_id) => ({ foursome_id: fid, player_id }));
const names = ["USA", "Europe"];

test("each 2 + 2 foursome becomes one pairs match, USA pair against Europe pair, partners by handicap", () => {
  const foursomes = [F("f1", "Group 1", "r1", "09:00:00"), F("f2", "Group 2", "r1", "09:12:00")];
  const fp = [...inF("f1", "p1", "p2", "p3", "p4"), ...inF("f2", "p5", "p6", "p7", "p8")];
  const r = matchesFromFoursomes({ type: "fourball", session: "r1", foursomes, foursomePlayers: fp, players, sideOf, sideNames: names });
  assert.equal(r.skipped.length, 0);
  assert.deepEqual(r.defs.map((d) => [d.label, d.a.map((p) => p.name), d.b.map((p) => p.name)]), [
    ["Group 1", ["Ann Able", "Cy Cole"], ["Bob Best", "Di Dunn"]],
    ["Group 2", ["Fay Fox", "Hal Hart"], ["Eli Ellis", "Gus Gray"]],
  ]);
});

test("a different day's foursomes give different partners, and another day's groups are ignored", () => {
  const foursomes = [F("f1", "Group 1", "r1", "09:00"), F("f3", "Group 1", "r2", "09:00"), F("f4", "Group 2", "r2", "09:10")];
  const fp = [...inF("f1", "p1", "p2", "p3", "p4"), ...inF("f3", "p1", "p6", "p2", "p5"), ...inF("f4", "p3", "p8", "p4", "p7")];
  const sunday = matchesFromFoursomes({ type: "foursomes", session: "r2", foursomes, foursomePlayers: fp, players, sideOf, sideNames: names });
  assert.deepEqual(sunday.defs.map((d) => d.a.map((p) => p.name).join("+")), ["Ann Able+Fay Fox", "Cy Cole+Hal Hart"]);
  assert.equal(sunday.defs.length, 2);
});

test("a foursome that isn't 2 and 2 is skipped with the reason, not guessed at", () => {
  const foursomes = [F("f1", "Group 1", "r1", "09:00"), F("f2", "Group 2", "r1", "09:10"), F("f3", "Group 3", "r1", "09:20")];
  const fp = [...inF("f1", "p1", "p3", "p6", "p2"), ...inF("f2", "p4", "p5"), ...inF("f3", "p7", "p8", "p1x")];
  const r = matchesFromFoursomes({ type: "fourball", session: "r1", foursomes, foursomePlayers: fp, players, sideOf, sideNames: names });
  assert.equal(r.defs.length, 0);
  assert.deepEqual(r.skipped.map((s) => [s.group, s.reason]), [
    ["Group 1", "3 USA and 1 Europe (a pairs match needs 2 and 2)"],
    ["Group 2", "0 USA and 2 Europe (a pairs match needs 2 and 2)"],
    ["Group 3", "1 USA and 1 Europe (a pairs match needs 2 and 2)"],
  ]);
});

test("singles: players of each side are paired off in handicap order, one match per pair", () => {
  const foursomes = [F("f1", "Group 1", "r1", "09:00"), F("f2", "Group 2", "r1", "09:10")];
  const fp = [...inF("f1", "p1", "p2", "p3", "p4"), ...inF("f2", "p5", "p6")];
  const r = matchesFromFoursomes({ type: "singles", session: "r1", foursomes, foursomePlayers: fp, players, sideOf, sideNames: names });
  assert.deepEqual(r.defs.map((d) => [d.label, d.a[0].name, d.b[0].name]), [
    ["Group 1 1", "Ann Able", "Bob Best"],
    ["Group 1 2", "Cy Cole", "Di Dunn"],
    ["Group 2", "Fay Fox", "Eli Ellis"],
  ]);
  assert.equal(r.skipped.length, 0);
});

test("players already in a match that day aren't used again; any number of foursomes works", () => {
  const foursomes = Array.from({ length: 6 }, (_, i) => F(`f${i}`, `Group ${i + 1}`, "r1", `0${9 + i}:00`));
  const fp = foursomes.flatMap((f, i) => inF(f.id, "p1", "p2", "p3", "p4").map((x) => ({ ...x, player_id: x.player_id }))).slice(0, 4);
  const busy = new Set(["p1"]);
  const r = matchesFromFoursomes({ type: "fourball", session: "r1", foursomes, foursomePlayers: fp, players, sideOf, busy, sideNames: names });
  assert.equal(r.defs.length, 0);
  assert.match(r.skipped[0].reason, /1 USA and 2 Europe/);
  // six foursomes of 2 + 2 give six matches
  const many = foursomes.flatMap((f) => inF(f.id, "p1", "p2", "p3", "p4"));
  assert.equal(matchesFromFoursomes({ type: "fourball", session: "r1", foursomes, foursomePlayers: many, players, sideOf, sideNames: names }).defs.length, 6);
});

test("a pasted list of names: first-last, last-first, a unique last name, and what can't be matched", () => {
  const text = "Ann Able\n  best, bob \nCOLE\n\nHart\nHal Hart\nNobody Atall\nann able";
  const r = matchNames(text, players);
  assert.deepEqual(r.matched.map((p) => p.name), ["Ann Able", "Bob Best", "Cy Cole", "Hal Hart"]);
  assert.deepEqual(r.unmatched, [
    { line: "Hart", reason: "more than one player has that last name" },
    { line: "Nobody Atall", reason: "no player with that name" },
  ]);
  assert.deepEqual(matchNames("", players), { matched: [], unmatched: [] });
});
