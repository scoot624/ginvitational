import test from "node:test";
import assert from "node:assert/strict";
import { planPosts, safeDedupeKey, teamSubjectOfKey } from "../src/lib/broadcastEngine.js";
import { computeGameRows } from "../src/lib/gameCalc.js";
import { TEAM_COPY, buildTeamHoleScores, computeTeamEvents, isPluralTeam, teamDisplayNames } from "../src/lib/teamBroadcast.js";

const PARS = [4, 4, 4, 3, 4, 3, 5, 3, 5, 4, 3, 5, 3, 4, 5, 4, 4, 5];
const STROKE_INDEX = [12, 10, 4, 14, 2, 8, 6, 18, 16, 9, 3, 17, 13, 5, 15, 1, 11, 7];
const NOW = Date.UTC(2026, 5, 6, 15, 0, 0);
const MIN = 60_000;
const game = { id: "g-bb", name: "Team Better Ball" };

// a team row as the Broadcast sees it (the same fields the Leaderboard's rows have)
const row = (id, lasts, holesPlayed, netToPar, displayRank) => ({ id, teamName: id, members: lasts.map((l, i) => ({ id: `${id}-${i}`, name: `Pat ${l}` })), holesPlayed, netToPar, displayRank });
const ctx = (over = {}) => ({
  now: NOW,
  eventName: "The Ginvitational",
  roundId: "r1",
  pars: PARS,
  game,
  label: "",
  rows: [],
  holeScores: new Map(),
  holeEvents: false,
  prevRanks: null,
  fieldTeamIds: new Set(),
  messages: [],
  ...over,
});
// scores posted one minute ago, so the round counts as live
const recent = (rows) => new Map(rows.map((r) => [r.id, new Map([[1, { gross: 4, at: NOW - MIN }]])]));
const saved = (events) => events.map((e, i) => ({ id: `m${i}`, kind: e.kind, dedupe_key: safeDedupeKey(e.dedupe), created_at: new Date(NOW - 30 * MIN).toISOString(), player_id: null }));

test("team names: last names joined with a slash in a fixed order, short form when long, full again on a clash", () => {
  const rows = [row("a", ["Lee", "Johnstone"], 3, 0, 1), row("b", ["Smith", "Jones", "Lee", "Johnstone"], 3, 0, 1)];
  const n = teamDisplayNames(rows);
  assert.equal(n.get("a"), "Johnstone/Lee"); // alphabetical, whichever order the members were listed in
  assert.equal(n.get("b"), "Johnstone/Jones/Lee/Smith");
  const long = [row("x", ["Montgomery-Featherstonehaugh", "Worthington"], 3, 0, 1), row("y", ["Able", "Best"], 3, 0, 1)];
  assert.equal(teamDisplayNames(long).get("x"), "Team Montgomery-Featherstonehaugh");
  // two long teams that would both be "Team Montgomery-Featherstonehaugh" keep their full names
  const clash = [row("x", ["Montgomery-Featherstonehaugh", "Worthington"], 3, 0, 1), row("z", ["Montgomery-Featherstonehaugh", "Zimmerman"], 3, 0, 2)];
  assert.deepEqual([...teamDisplayNames(clash).values()], ["Montgomery-Featherstonehaugh/Worthington", "Montgomery-Featherstonehaugh/Zimmerman"]);
  // a team with nobody on it falls back to its saved name; multi-word last names stay whole
  assert.equal(teamDisplayNames([{ id: "q", teamName: "Reds", members: [], holesPlayed: 0 }]).get("q"), "Reds");
  assert.equal(teamDisplayNames([{ id: "v", members: [{ id: "1", name: "Sam Van Der Berg" }, { id: "2", name: "Al Lee" }] }]).get("v"), "Lee/Van Der Berg");
  assert.equal(isPluralTeam("Johnstone/Lee", [1, 2]), true);
  assert.equal(isPluralTeam("Johnstone", [1]), false);
  assert.equal(isPluralTeam("Team Johnstone", [1, 2]), false);
});

test("a new team leader gets exactly one card, naming the team with the Leaderboard's score", () => {
  const rows = [row("a", ["Johnstone", "Lee"], 6, -3, 1), row("b", ["Able", "Best"], 6, -1, 2), row("c", ["Cole", "Dunn"], 6, 2, 3)];
  const ev = computeTeamEvents(ctx({ rows, holeScores: recent(rows) }));
  const leaders = ev.filter((e) => e.kind === "team_leader");
  assert.equal(leaders.length, 1);
  assert.match(leaders[0].text, /Johnstone\/Lee/);
  assert.match(leaders[0].text, /-3/);
  assert.equal(leaders[0].playerId, null);
  assert.equal(leaders[0].subject, "g-bb:a");
  assert.ok(leaders[0].dedupe.includes("g-bb") && leaders[0].dedupe.includes("a"));
  assert.ok(!leaders[0].dedupe.some((p) => String(p).includes("-0") || String(p).includes("-1")), "built from the team, never from a player id");
});

test("the same leader isn't announced again, and a change of leader is, once", () => {
  const rows = [row("a", ["Johnstone", "Lee"], 6, -3, 1), row("b", ["Able", "Best"], 6, -1, 2), row("c", ["Cole", "Dunn"], 6, 2, 3)];
  const first = computeTeamEvents(ctx({ rows, holeScores: recent(rows) }));
  const log = saved(first.filter((e) => e.kind === "team_leader"));
  assert.equal(computeTeamEvents(ctx({ rows, holeScores: recent(rows), messages: log })).filter((e) => e.kind === "team_leader").length, 0);
  const flipped = [row("a", ["Johnstone", "Lee"], 7, -1, 2), row("b", ["Able", "Best"], 7, -2, 1), row("c", ["Cole", "Dunn"], 7, 2, 3)];
  const next = computeTeamEvents(ctx({ rows: flipped, holeScores: recent(flipped), messages: log })).filter((e) => e.kind === "team_leader");
  assert.equal(next.length, 1);
  assert.match(next[0].text, /Able\/Best/);
});

test("last place, only once there are three teams, and not before 3 counted holes", () => {
  const rows = [row("a", ["Johnstone", "Lee"], 6, -3, 1), row("b", ["Able", "Best"], 6, -1, 2), row("c", ["Cole", "Dunn"], 6, 2, 3)];
  const ev = computeTeamEvents(ctx({ rows, holeScores: recent(rows) }));
  const lex = ev.filter((e) => e.kind === "team_lex");
  assert.equal(lex.length, 1);
  assert.match(lex[0].text, /Cole\/Dunn/);
  const two = rows.slice(0, 2);
  assert.equal(computeTeamEvents(ctx({ rows: two, holeScores: recent(two) })).filter((e) => e.kind === "team_lex").length, 0);
  const early = [row("a", ["Johnstone", "Lee"], 2, -3, 1), row("b", ["Able", "Best"], 2, -1, 2), row("c", ["Cole", "Dunn"], 2, 2, 3)];
  assert.equal(computeTeamEvents(ctx({ rows: early, holeScores: recent(early) })).length, 0);
});

test("each game has its own memory, and every card starts with its game when several are running", () => {
  const rows = [row("a", ["Johnstone", "Lee"], 6, -3, 1), row("b", ["Able", "Best"], 6, -1, 2), row("c", ["Cole", "Dunn"], 6, 2, 3)];
  const first = computeTeamEvents(ctx({ rows, holeScores: recent(rows), label: "Team Better Ball" }));
  assert.ok(first.every((e) => e.text.startsWith("Team Better Ball: ")));
  const log = saved(first);
  // the same standings in ANOTHER game still get their own first leader card
  const other = computeTeamEvents(ctx({ rows, holeScores: recent(rows), game: { id: "g-scr", name: "Scramble" }, messages: log }));
  assert.equal(other.filter((e) => e.kind === "team_leader").length, 1);
  // ...while the first game stays quiet
  assert.equal(computeTeamEvents(ctx({ rows, holeScores: recent(rows), messages: log })).length, 0);
  // and one game running needs no label
  assert.ok(!computeTeamEvents(ctx({ rows, holeScores: recent(rows) })).some((e) => e.text.includes(": ") && e.text.startsWith("Team Better Ball")));
});

test("moving up or down two or more places, and entering the Top 5, each get one team card", () => {
  const six = ["a", "b", "c", "d", "e", "f"].map((id, i) => row(id, [`Last${id.toUpperCase()}`, "Lee"], 6, i, i + 1));
  const prev = new Map([["a", 1], ["b", 2], ["c", 3], ["d", 4], ["e", 5], ["f", 6]]);
  // f jumps from 6th to 1st; a slips to 2nd (one place: no card)
  const moved = [six[5], six[0], six[1], six[2], six[3], six[4]].map((r, i) => ({ ...r, displayRank: i + 1 }));
  const ev = computeTeamEvents(ctx({ rows: moved, holeScores: recent(moved), prevRanks: prev }));
  const f = ev.filter((e) => e.subject === "g-bb:f");
  assert.deepEqual(f.map((e) => e.kind).sort(), ["team_leader", "team_top5"]); // leader and Top 5 entry; planPosts keeps the better one
  assert.ok(!ev.some((e) => e.kind === "team_swing" && e.subject === "g-bb:a"));
  // a 1-place move is not a card; a 2-place move down is
  const small = six.map((r) => ({ ...r }));
  const swapped = [small[1], small[0], ...small.slice(2)].map((r, i) => ({ ...r, displayRank: i + 1 }));
  assert.equal(computeTeamEvents(ctx({ rows: swapped, holeScores: recent(swapped), prevRanks: prev })).filter((e) => e.kind === "team_swing").length, 0);
  const down = [small[1], small[2], small[0], ...small.slice(3)].map((r, i) => ({ ...r, displayRank: i + 1 }));
  const swing = computeTeamEvents(ctx({ rows: down, holeScores: recent(down), prevRanks: prev })).filter((e) => e.kind === "team_swing");
  assert.equal(swing.length, 1);
  assert.match(swing[0].text, /LastA\/Lee/);
  assert.match(swing[0].text, /2/);
});

test("team wording is plural for a team and singular for a one-player team, in every template", () => {
  const sets = Object.entries(TEAM_COPY).filter(([k]) => k !== "war");
  const verbsSingular = "grabs|takes|climbs|slides|wears|rockets|jumps|makes|tumbles|drops|slips|leads|moves|breaks|crashes|is";
  const verbsPlural = "grab|take|climb|slide|wear|rocket|jump|make|tumble|drop|slip|lead|move|break|crash|are";
  for (const [kind, templates] of sets) {
    assert.ok(templates.length >= 3 && templates.length <= 5, `${kind} has 3 to 5 variants`);
    templates.forEach((t, i) => {
      const args = { score: "-3", holes: 6, spots: 3, rank: 2, what: "an eagle", gross: 3, par: 5, hole: 7 };
      const pl = t({ ...args, n: "Johnstone/Lee", p: true });
      const si = t({ ...args, n: "Johnstone", p: false });
      assert.doesNotMatch(pl, new RegExp(`Johnstone/Lee (${verbsSingular})\\b`), `${kind} #${i} (plural): ${pl}`);
      assert.doesNotMatch(si, new RegExp(`Johnstone (${verbsPlural})\\b`), `${kind} #${i} (singular): ${si}`);
      assert.doesNotMatch(pl + si, /undefined|NaN/);
    });
  }
  const text = TEAM_COPY.leader[0]({ n: "Johnstone/Lee", p: true, score: "-3", holes: 6 });
  assert.match(text, /Johnstone\/Lee grab the lead/);
  assert.match(TEAM_COPY.swingDown[3]({ n: "Johnstone/Lee", p: true, spots: 2, rank: 5 }), /Johnstone\/Lee are down 2 to #5/);
});

test("a hole in one or eagle is announced once for the team, however many teammates posted it", () => {
  const rows = [row("a", ["Johnstone", "Lee"], 7, -4, 1), row("b", ["Able", "Best"], 7, 0, 2)];
  // a scramble: both partners posted the same 1
  const holeScores = new Map([["a", new Map([[7, { gross: 1, at: NOW - MIN }]])], ["b", new Map()]]);
  const ev = computeTeamEvents(ctx({ rows, holeScores, holeEvents: true }));
  const aces = ev.filter((e) => e.kind === "ace");
  assert.equal(aces.length, 1);
  assert.match(aces[0].text, /Johnstone\/Lee aced #7/);
  assert.equal(aces[0].playerId, null);
  // off when an individual game already announces them
  assert.equal(computeTeamEvents(ctx({ rows, holeScores, holeEvents: false })).filter((e) => e.kind === "ace").length, 0);
  // an eagle on a par 5
  const eagle = computeTeamEvents(ctx({ rows, holeEvents: true, holeScores: new Map([["a", new Map([[7, { gross: 3, at: NOW - MIN }]])]]) })).filter((e) => e.kind === "eagle");
  assert.equal(eagle.length, 1);
  assert.match(eagle[0].text, /Johnstone\/Lee/);
});

test("buildTeamHoleScores takes the best score on a hole and the latest time it was posted", () => {
  const r = row("a", ["Johnstone", "Lee"], 2, 0, 1);
  const byPlayer = new Map([["a-0", { 1: 5, 2: 4 }], ["a-1", { 1: 4 }]]);
  const m = buildTeamHoleScores([r], byPlayer, { "a-0|1": 1000, "a-1|1": 3000, "a-0|2": 2000 });
  assert.deepEqual(m.get("a").get(1), { gross: 4, at: 3000 });
  assert.deepEqual(m.get("a").get(2), { gross: 4, at: 2000 });
});

test("recaps list the teams with their totals, and the final cards name the champion team (plural) and the LEX", () => {
  const rows = [row("a", ["Johnstone", "Lee"], 18, -5, 1), row("b", ["Able", "Best"], 18, -2, 2), row("c", ["Cole", "Dunn"], 18, 3, 3)];
  const field = new Set(["a", "b", "c"]);
  const ev = computeTeamEvents(ctx({ rows, holeScores: recent(rows), fieldTeamIds: field }));
  const recaps = ev.filter((e) => e.kind === "team_recap");
  assert.equal(recaps.length, 2); // halfway and half home
  assert.match(recaps[0].text, /1\. Johnstone\/Lee -5 \(thru 18\)/);
  assert.match(recaps[0].text, /3\. Cole\/Dunn \+3 \(thru 18\)/);
  const champ = ev.find((e) => e.kind === "team_champion");
  assert.match(champ.text, /Congratulations to Johnstone\/Lee, champions of The Ginvitational, winning by 3 shots!/);
  assert.match(ev.find((e) => e.kind === "team_lexfinal").text, /The LEX goes to Cole\/Dunn, who lost by 5 shots/);
  // a tie for the lead names both teams
  const tie = [row("a", ["Johnstone", "Lee"], 18, -5, 1), row("b", ["Able", "Best"], 18, -5, 1), row("c", ["Cole", "Dunn"], 18, 3, 3)];
  assert.match(computeTeamEvents(ctx({ rows: tie, holeScores: recent(tie), fieldTeamIds: field })).find((e) => e.kind === "team_champion").text, /2-way tie for the lead: Johnstone\/Lee and Able\/Best/);
  // nothing is announced twice
  const done = saved(ev);
  assert.equal(computeTeamEvents(ctx({ rows, holeScores: recent(rows), fieldTeamIds: field, messages: done })).length, 0);
});

test("a team card's game and team come back out of its saved key", () => {
  assert.equal(teamSubjectOfKey(safeDedupeKey(["team_swing", "G1", "r1", "T9", 3, 1])), "g1:t9");
  assert.equal(teamSubjectOfKey(safeDedupeKey(["swing", "p1", "r1", 3, 1])), null);
  assert.equal(teamSubjectOfKey(null), null);
});

test("planPosts: one card per team per check, a team's movement cards pause for 20 minutes, and individual players are untouched", () => {
  const swing = { kind: "team_swing", text: "x", dedupe: ["team_swing", "g-bb", "r1", "a", 5, 2], playerId: null, subject: "g-bb:a" };
  const top5 = { kind: "team_top5", text: "y", dedupe: ["team_top5", "g-bb", "r1", "a", 6, 2], playerId: null, subject: "g-bb:a" };
  const leader = { kind: "team_leader", text: "z", dedupe: ["team_leader", "g-bb", "r1", "a", "first"], playerId: null, subject: "g-bb:a" };
  // the team leads AND moved: the leader card is shown, the others are saved hidden so they never appear later
  const out = planPosts([swing, top5, leader], { now: NOW, messages: [] });
  assert.deepEqual(out.filter((o) => !o.kind.startsWith("hidden_")).map((o) => o.kind), ["team_leader"]);
  assert.equal(out.filter((o) => o.kind.startsWith("hidden_")).length, 2);
  // a swing card for that team was posted 5 minutes ago: this one is held back
  const posted = [{ id: "m1", kind: "team_swing", dedupe_key: safeDedupeKey(["team_swing", "g-bb", "r1", "a", 3, 1]), created_at: new Date(NOW - 5 * MIN).toISOString(), player_id: null }];
  const held = planPosts([{ ...swing, dedupe: ["team_swing", "g-bb", "r1", "a", 5, 4] }], { now: NOW, messages: posted });
  assert.equal(held[0].kind, "hidden_team_swing");
  // a different team, or the same team 30 minutes later, is fine
  const other = planPosts([{ ...swing, subject: "g-bb:b", dedupe: ["team_swing", "g-bb", "r1", "b", 5, 2] }], { now: NOW, messages: posted });
  assert.equal(other[0].kind, "team_swing");
  const later = planPosts([{ ...swing, dedupe: ["team_swing", "g-bb", "r1", "a", 5, 4] }], { now: NOW + 30 * MIN, messages: posted });
  assert.equal(later[0].kind, "team_swing");
  // the same moves for a different GAME are not held back by the first game's card
  const otherGame = planPosts([{ ...swing, subject: "g-scr:a", dedupe: ["team_swing", "g-scr", "r1", "a", 5, 2] }], { now: NOW, messages: posted });
  assert.equal(otherGame[0].kind, "team_swing");
  // individual cards behave as before
  const indiv = planPosts([{ kind: "swing", text: "s", dedupe: ["swing", "p1", "r1", 9, 1], playerId: "p1" }], { now: NOW, messages: [] });
  assert.equal(indiv[0].kind, "swing");
});

test("with the Leaderboard's own scoring: a 4-person team's hole only counts when its counting rule can be filled", () => {
  // 2 net + 1 gross per hole: a hole counts for a team once two players have posted (two nets, and one of them is the gross)
  const members = { A: ["a1", "a2", "a3", "a4"], B: ["b1", "b2", "b3", "b4"] };
  const players = Object.values(members).flat().map((id, i) => ({ id, name: `Pat ${id.toUpperCase()}`, handicap: 10 + i }));
  const playersById = new Map(players.map((p) => [p.id, p]));
  const teams = [{ id: "A", name: "A", game_id: "g4" }, { id: "B", name: "B", game_id: "g4" }];
  const teamMembersByTeam = new Map(Object.entries(members));
  const g4 = { id: "g4", name: "Foursome Better Ball", format: "better_ball_4", handicap_pct: 80, counting_rule: { scoresCounted: 3, slots: ["net", "net", "gross"] } };
  const base = { players, teams, teamMembersByTeam, playersById, PARS, STROKE_INDEX, fieldOffset: 0, credit: undefined };
  const post = (rowsOf) => new Map(rowsOf.map(([id, holes]) => [id, holes]));
  const toRows = (g) => g.map((r) => ({ id: r.id, teamName: r.teamName, members: r.members, holesPlayed: r.holesPlayed, netToPar: r.toPar, displayRank: r.displayRank }));
  const eventsFor = (scoresByPlayer) => {
    const rows = toRows(computeGameRows(g4, { ...base, scoresByPlayer }));
    const times = {};
    for (const [pid, holes] of scoresByPlayer) for (const h of Object.keys(holes)) times[`${pid}|${h}`] = NOW - MIN;
    return { rows, events: computeTeamEvents(ctx({ game: g4, rows, holeScores: buildTeamHoleScores(rows, scoresByPlayer, times) })) };
  };
  // Team A has everyone through 4 holes; team B has only ONE player posting: B's holes don't count yet, so nothing is announced
  const partial = eventsFor(post([...["a1", "a2", "a3", "a4"].map((id) => [id, { 1: 4, 2: 4, 3: 5, 4: 3 }]), ["b1", { 1: 4, 2: 4, 3: 4, 4: 3 }]]));
  assert.equal(partial.rows.find((r) => r.id === "B").holesPlayed, 0);
  assert.equal(partial.events.length, 0, "no leader or movement card from a half-entered hole");
  // once a second teammate posts, B's holes count and the standings (and the leader card) follow the Leaderboard's own rows
  const full = eventsFor(post([...["a1", "a2", "a3", "a4"].map((id) => [id, { 1: 4, 2: 4, 3: 5, 4: 3 }]), ["b1", { 1: 4, 2: 4, 3: 4, 4: 3 }], ["b2", { 1: 4, 2: 4, 3: 4, 4: 3 }]]));
  assert.equal(full.rows.find((r) => r.id === "B").holesPlayed, 4);
  const lead = full.events.find((e) => e.kind === "team_leader");
  assert.ok(lead);
  const top = full.rows.find((r) => r.displayRank === 1);
  assert.match(lead.text, new RegExp(top.members.map((m) => m.name.split(" ")[1]).sort().join("/").replace(/\//g, "\\/")));
  assert.match(lead.text, new RegExp(String(top.netToPar > 0 ? `\\+${top.netToPar}` : top.netToPar === 0 ? "E" : top.netToPar)));
});

test("a team with a player missing still works with whoever is there", () => {
  const rows = [row("a", ["Johnstone"], 6, -3, 1), row("b", ["Able", "Best"], 6, -1, 2), row("c", ["Cole", "Dunn"], 6, 2, 3)];
  const ev = computeTeamEvents(ctx({ rows, holeScores: recent(rows) }));
  const leader = ev.find((e) => e.kind === "team_leader");
  assert.match(leader.text, /Johnstone /); // a one-player team reads singular: "Johnstone grabs/takes/climbs..."
  assert.doesNotMatch(leader.text, /Johnstone (grab|take|climb|lead) /);
});

test("in a small field the recap lists each team once: leaders and The LEX only when there is room for both", () => {
  const field = (n) => Array.from({ length: n }, (_, i) => row(`t${i + 1}`, [`Last${i + 1}`, "Lee"], 9, i - 2, i + 1));
  const recapFor = (rows) => computeTeamEvents(ctx({ rows, holeScores: recent(rows), fieldTeamIds: new Set(rows.map((r) => r.id)) })).find((e) => e.kind === "team_recap").text;
  const two = recapFor(field(2));
  assert.match(two, /Standings: 1\. Last1\/Lee .*2\. Last2\/Lee/);
  assert.doesNotMatch(two, /LEX/);
  const four = recapFor(field(4));
  assert.match(four, /Leaders: 1\. Last1\/Lee .*3\. Last3\/Lee/);
  assert.match(four, /The LEX: 4\. Last4\/Lee/);
  assert.doesNotMatch(four.split("The LEX:")[1], /Last[123]\//); // nobody listed in both
  const eight = recapFor(field(8)).split("The LEX:");
  assert.match(eight[1], /6\. Last6\/Lee.*8\. Last8\/Lee/);
});
