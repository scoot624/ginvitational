import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import XLSX from "xlsx";
import { parseWorkbook, planWorkbook } from "../src/lib/workbook.js";
import { buildSegments, gameInsertFromSpec } from "../src/lib/gameBuilder.js";
import { parseGameRows, parseSegments, planGames, uncoveredHoles } from "../src/lib/workbookGames.js";
import { sheetsFromWorkbook } from "../src/features/import/readWorkbook.js";
import { buildWorkbookBuffer } from "../src/features/import/workbookTemplate.js";

const ctxWith = (over = {}) => ({
  appSettings: { event_name: "E", handicap_basis: "course", multi_game_enabled: true, multi_round_enabled: false, tagline: null, logo_data: null, drinking: null },
  rounds: [{ id: "r1", label: "Round 1", is_active: true }],
  foursomes: [],
  players: [],
  foursomePlayers: [],
  games: [],
  matchReady: true,
  ...over,
});
const withRows = (rows) => rows.map((r, i) => ({ _row: i + 2, ...r }));
const person = (team, time, hole, first, last, hcp, side) => ({ team, tee_time: time, starting_hole: hole, first_name: first, last_name: last, handicap: hcp, charity: "", ...(side ? { side } : {}) });
// two foursomes of four: Group 1 and Group 2
const TWO_GROUPS = [
  person("Group 1", "9:00 AM", 1, "Ann", "Able", 4, "USA"),
  person("Group 1", "", "", "Bob", "Best", 10, "Europe"),
  person("Group 1", "", "", "Cy", "Cole", 14, "USA"),
  person("Group 1", "", "", "Di", "Dunn", 20, "Europe"),
  person("Group 2", "9:12 AM", 1, "Eli", "Ellis", 8, "Europe"),
  person("Group 2", "", "", "Fay", "Fox", 12, "USA"),
  person("Group 2", "", "", "Gus", "Gray", 16, "Europe"),
  person("Group 2", "", "", "Hal", "Hart", 24, "USA"),
];
const plan = (games, players = TWO_GROUPS, ctx = ctxWith()) => planWorkbook(parseWorkbook({ Players: withRows(players), Games: withRows(games) }), ctx);
const texts = (list) => list.map((p) => p.text).join("\n");

test("a Ryder Cup row: sides come from the Side column, names default to USA and Europe", () => {
  const p = plan([{ game: "Ryder Cup", type: "Ryder Cup" }]);
  assert.equal(p.ok, true, texts(p.errors));
  const g = p.games[0];
  assert.equal(g.action, "create");
  assert.deepEqual(g.sideA, ["Ann Able", "Cy Cole", "Fay Fox", "Hal Hart"]);
  assert.deepEqual(g.sideB, ["Bob Best", "Di Dunn", "Eli Ellis", "Gus Gray"]);
  assert.equal(p.counts.newGames, 1);
  assert.equal(p.nothingToDo, false);
  assert.deepEqual(gameInsertFromSpec(g.spec), {
    name: "Ryder Cup",
    format: "ryder_cup",
    handicap_pct: 100,
    is_default: false,
    active: true,
    sort_order: 0,
    config: { handicapMode: "off_lowest", pointsWin: 1, pointsHalf: 0.5, sideA: { name: "USA" }, sideB: { name: "Europe" } },
  });
});

test("a Ryder Cup with its own side names, match handicap and points", () => {
  const rows = TWO_GROUPS.map((r) => ({ ...r, side: r.side === "USA" ? "Team Scott" : "Team Dan" }));
  const p = plan([{ game: "Cup", type: "Ryder Cup", side_a: "Team Scott", side_b: "Team Dan", match_handicap: "Gross (no handicap)", "points_for_a_win": 2, "points_for_a_half": 1 }], rows);
  assert.equal(p.ok, true, texts(p.errors));
  const cfg = gameInsertFromSpec(p.games[0].spec).config;
  assert.deepEqual(cfg, { handicapMode: "gross", pointsWin: 2, pointsHalf: 1, sideA: { name: "Team Scott" }, sideB: { name: "Team Dan" } });
  assert.equal(p.games[0].sideA.length, 4);
});

test("Ryder Cup problems: a side with nobody, a side that isn't one of the two, a player on two sides", () => {
  const onlyUsa = TWO_GROUPS.map((r) => ({ ...r, side: "USA" }));
  assert.match(texts(plan([{ type: "Ryder Cup" }], onlyUsa).errors), /nobody is on Europe/);
  const typo = TWO_GROUPS.map((r, i) => ({ ...r, side: i === 0 ? "Asia" : r.side }));
  assert.match(texts(plan([{ type: "Ryder Cup" }], typo).errors), /Players row 2: the Side "Asia" isn't one of the Ryder Cup's sides \(USA or Europe\)/);
  const direct = planGames(parseGameRows(withRows([{ type: "Ryder Cup" }])).specs, {
    sideRows: [{ name: "Ann Able", side: "USA", row: 2 }, { name: "Ann Able", side: "Europe", row: 9 }, { name: "Bob Best", side: "Europe", row: 3 }],
  });
  assert.match(texts(direct.problems), /Ann Able is on side "USA" on row 2 but "Europe" on row 9/);
});

test("players with no Side get a warning, and the sides being different sizes does too", () => {
  const rows = TWO_GROUPS.map((r, i) => ({ ...r, side: i === 7 ? "" : i === 6 ? "USA" : r.side }));
  const p = plan([{ type: "Ryder Cup" }], rows);
  assert.equal(p.ok, true, texts(p.errors));
  assert.match(texts(p.warnings), /1 player has no Side, so isn't on either side \(Hal Hart\)/);
  assert.match(texts(p.warnings), /the sides aren't the same size \(USA 4, Europe 3\)/);
});

test("the Side column is ignored, with a note, when there is no new Ryder Cup", () => {
  const p = plan([{ type: "Individual Net" }]);
  assert.match(texts(p.warnings), /Side column on the Players sheet isn't used/);
});

test("every game type reads, with the same defaults Add Game uses", () => {
  const p = plan([
    { game: "Net", type: "Individual Net" },
    { game: "Gross", type: "Individual Gross" },
    { game: "BB2", type: "2-Man Better Ball" },
    { game: "BB4", type: "4-Man Better Ball", counting: "2 Gross + 1 Net", "handicap_%": 85 },
    { game: "S2", type: "2-Man Scramble" },
    { game: "S4", type: "4-Man Scramble", "scramble_%": "40/30/20/10" },
    { game: "Alt", type: "2-Man Alternate Shot" },
    { game: "MP", type: "Match Play" },
  ], TWO_GROUPS.map(({ side, ...r }) => r));
  assert.equal(p.ok, true, texts(p.errors));
  const row = (n) => gameInsertFromSpec(p.games.find((g) => g.name === n).spec);
  assert.deepEqual(row("Net").counting_rule, { scoresCounted: 1, slots: ["net"] });
  assert.equal(row("Net").handicap_pct, 100);
  assert.deepEqual(row("Gross").counting_rule, { scoresCounted: 1, slots: ["gross"] });
  assert.deepEqual([row("BB2").handicap_pct, row("BB2").counting_rule], [90, { scoresCounted: 1, slots: ["net"] }]);
  assert.deepEqual([row("BB4").handicap_pct, row("BB4").counting_rule], [85, { scoresCounted: 3, slots: ["gross", "gross", "net"] }]);
  assert.deepEqual(row("S2").handicap_allowance, [35, 15]);
  assert.deepEqual(row("S4").handicap_allowance, [40, 30, 20, 10]);
  assert.deepEqual(row("Alt").handicap_allowance, [35, 15]);
  assert.equal(row("MP").config.handicapMode, "off_lowest");
  assert.equal(row("MP").config.sideA, undefined);
  assert.deepEqual(p.games.map((g) => gameInsertFromSpec(g.spec).sort_order), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(p.counts.newGames, 8);
});

test("a team game's teams come from the foursomes: pairs for a 2-man game, whole foursomes for a 4-man game", () => {
  const noSides = TWO_GROUPS.map(({ side, ...r }) => r);
  const pairs = plan([{ type: "2-Man Better Ball" }], noSides).games[0];
  assert.equal(pairs.teams, 4);
  assert.match(pairs.lines[0], /4 teams of 2, made from the foursomes/);
  const fours = plan([{ type: "4-Man Better Ball" }], noSides).games[0];
  assert.equal(fours.teams, 2);
  const none = plan([{ type: "2-Man Better Ball" }], []);
  assert.match(texts(none.errors), /no teams to build from/);
  // a short foursome is a warning, not an error
  const short = plan([{ type: "4-Man Better Ball" }], noSides.slice(0, 7));
  assert.equal(short.ok, true);
  assert.match(texts(short.warnings), /1 team doesn't have exactly 4 players \(Group 2: 3\)/);
});

test("a team game with no players in the file uses the foursomes already in the event", () => {
  const ctx = ctxWith({
    players: [{ id: "p1", name: "Ann Able", handicap: 4, team_label: "Group 1" }, { id: "p2", name: "Bob Best", handicap: 10, team_label: "Group 1" }],
  });
  const p = plan([{ type: "2-Man Better Ball" }], [], ctx);
  assert.equal(p.ok, true, texts(p.errors));
  assert.equal(p.games[0].teams, 1);
});

test("a Multi-Format Round: team size, and holes by format, with Add Game's defaults", () => {
  const p = plan([{ game: "Day", type: "Multi-Format Round", team_size: 2, segments: "1-6 Scramble; 7-12 Better Ball; 13-18 Total Score" }], TWO_GROUPS.map(({ side, ...r }) => r));
  assert.equal(p.ok, true, texts(p.errors));
  const row = gameInsertFromSpec(p.games[0].spec);
  assert.equal(row.segments.length, 3);
  assert.deepEqual(row.segments[0], { holes: [1, 2, 3, 4, 5, 6], formatType: "shared", label: "Scramble", handicapAllowance: { lowPct: 35, highPct: 15 } });
  assert.deepEqual(row.segments[1].countingRule, { scoresCounted: 1, slots: ["net"] });
  assert.equal(row.segments[1].handicapPct, 100);
  assert.deepEqual(row.segments[2].countingRule, { scoresCounted: 2, slots: ["net", "net"] });
  assert.equal(row.segments[2].holes.length, 6);
  assert.equal(row.counting_rule, undefined);
});

test("segments: own percentages, the wrong team size, bad text, and holes nobody covers", () => {
  const ok = parseSegments("1-9 Scramble 40/20; 10-18 Better Ball 90%", 2);
  assert.deepEqual(ok.problems, []);
  assert.deepEqual([ok.segments[0].lowPct, ok.segments[0].highPct, ok.segments[1].handicapPct], [40, 20, 90]);
  assert.match(parseSegments("1-9 Alternate Shot", 4).problems[0], /Alternate Shot isn't available for a team of 4/);
  assert.match(parseSegments("1-9 Karaoke", 2).problems[0], /"Karaoke" isn't a segment type/);
  assert.match(parseSegments("nine holes of scramble", 2).problems[0], /isn't a segment/);
  assert.match(parseSegments("0-9 Scramble", 2).problems[0], /1 to 18, lowest first/);
  assert.match(parseSegments("1-9 Scramble 40", 2).problems[0], /two percentages/);
  assert.deepEqual(uncoveredHoles(parseSegments("1-6 Scramble", 2).segments), [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
  const gaps = plan([{ type: "Multi-Format Round", team_size: 2, segments: "1-6 Scramble" }], TWO_GROUPS.map(({ side, ...r }) => r));
  assert.match(texts(gaps.warnings), /holes 7, 8, 9, 10 and 8 more aren't in any segment/);
  // the shared builder gives Add Game and the workbook the same segments
  assert.deepEqual(buildSegments(ok.segments, 2)[0].holes.length, 9);
});

test("clear errors for rows that can't be read", () => {
  const e = (rows, players = TWO_GROUPS) => texts(plan(rows, players).errors);
  assert.match(e([{ game: "X" }]), /Type is missing/);
  assert.match(e([{ type: "Skins" }]), /"Skins" isn't a game type\. Choose one from the list: Individual Net/);
  assert.match(e([{ game: "A", type: "Match Play" }, { game: "a", type: "Ryder Cup" }]), /two games called "a"/);
  assert.match(e([{ type: "2-Man Better Ball", "handicap_%": "lots" }]), /Handicap % must be a whole number from 1 to 200/);
  assert.match(e([{ type: "2-Man Better Ball", counting: "Three Net" }]), /"Three Net" isn't a counting rule for 2-Man Better Ball/);
  assert.match(e([{ type: "4-Man Scramble", "scramble_%": "35/15" }]), /needs 4 numbers, lowest handicap first/);
  assert.match(e([{ type: "Multi-Format Round" }]), /Team size is missing/);
  assert.match(e([{ type: "Multi-Format Round", team_size: 3, segments: "1-18 Scramble" }]), /Team size must be 2 or 4/);
  assert.match(e([{ type: "Multi-Format Round", team_size: 2 }]), /Segments are missing/);
  assert.match(e([{ type: "Match Play", match_handicap: "Handicap-ish" }]), /"Handicap-ish" isn't a Match handicap/);
  assert.match(e([{ type: "Match Play", "points_for_a_win": 0 }]), /Points for a win must be above 0/);
  assert.match(e([{ type: "Ryder Cup", side_a: "USA", side_b: "usa" }]), /two sides need different names/);
});

test("a column that doesn't apply to the game is flagged, not silently dropped", () => {
  const p = plan([{ game: "Net", type: "Individual Net", segments: "1-18 Scramble", side_a: "USA" }], TWO_GROUPS.map(({ side, ...r }) => r));
  assert.equal(p.ok, true);
  assert.match(texts(p.warnings), /Segments isn't used by Individual Net \(ignored\)/);
  assert.match(texts(p.warnings), /Side A isn't used by Individual Net \(ignored\)/);
});

test("a game that's already in the event is left alone, whatever the row says", () => {
  const ctx = ctxWith({ games: [{ name: "Ryder Cup", format: "ryder_cup" }, { name: "Net", format: "individual_net" }] });
  const p = plan([{ game: "ryder cup", type: "Ryder Cup" }, { game: "Net", type: "Match Play" }], TWO_GROUPS, ctx);
  assert.equal(p.ok, true, texts(p.errors));
  assert.deepEqual(p.games.map((g) => g.action), ["exists", "exists"]);
  assert.equal(p.counts.newGames, 0);
  assert.equal(p.counts.existingGames, 2);
  assert.match(texts(p.warnings), /Net: already exists as a Individual Net, so this row is skipped/);
  // nothing new anywhere in the file: nothing to import
  const nothing = plan([{ game: "Ryder Cup", type: "Ryder Cup" }], [], ctx);
  assert.equal(nothing.nothingToDo, true);
});

test("sort order carries on after the games already there", () => {
  const ctx = ctxWith({ games: [{ name: "Existing", format: "individual_net" }, { name: "Another", format: "individual_gross" }] });
  const p = plan([{ game: "New", type: "Individual Net" }], [], ctx);
  assert.equal(gameInsertFromSpec(p.games[0].spec).sort_order, 2);
});

test("Match Play and Ryder Cup need the one-time database change", () => {
  const p = plan([{ type: "Match Play" }], TWO_GROUPS.map(({ side, ...r }) => r), ctxWith({ matchReady: false }));
  assert.match(texts(p.errors), /Match Play needs a one-time database change/);
  const fine = plan([{ type: "Individual Net" }], [], ctxWith({ matchReady: false }));
  assert.equal(fine.ok, true);
});

test("more than one game while 'multiple games' is off is a warning, never a block", () => {
  const off = ctxWith({ appSettings: { ...ctxWith().appSettings, multi_game_enabled: false } });
  const p = plan([{ game: "A", type: "Individual Net" }, { game: "B", type: "Individual Gross" }], [], off);
  assert.equal(p.ok, true);
  assert.match(texts(p.warnings), /Enable multiple games for this event.+No/);
  const one = plan([{ game: "A", type: "Individual Net" }], [], off);
  assert.doesNotMatch(texts(one.warnings), /Enable multiple games/);
});

test("a file with only a Games sheet is a valid upload; an empty Games sheet changes nothing", () => {
  const only = planWorkbook(parseWorkbook({ Games: withRows([{ type: "Individual Net" }]) }), ctxWith());
  assert.equal(only.ok, true, texts(only.errors));
  assert.equal(only.counts.newGames, 1);
  const empty = planWorkbook(parseWorkbook({ Players: withRows(TWO_GROUPS.map(({ side, ...r }) => r)), Games: [] }), ctxWith());
  assert.equal(empty.games.length, 0);
  assert.equal(empty.ok, true);
});

test("the template has a Games sheet with dropdowns and a Side column, and its own example row reads back cleanly", async () => {
  const buf = await buildWorkbookBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Players", "Settings", "Rounds", "Games", "How to fill this in"]);
  const players = wb.getWorksheet("Players");
  assert.equal(players.getRow(1).getCell(10).value, "Side");
  const games = wb.getWorksheet("Games");
  assert.deepEqual(games.getRow(1).values.slice(1), ["Game", "Type", "Handicap %", "Counting", "Scramble %", "Team size", "Segments", "Side A", "Side B", "Match handicap", "Points for a win", "Points for a half"]);
  assert.match(games.getCell("B2").dataValidation.formulae[0], /Individual Net.*Ryder Cup/);
  assert.match(games.getCell("D2").dataValidation.formulae[0], /Best Net/);
  assert.match(games.getCell("J2").dataValidation.formulae[0], /Strokes off the lowest/);
  // the blank template as uploaded: nothing to do, nothing wrong
  const read = sheetsFromWorkbook(XLSX, XLSX.read(buf, { type: "buffer" }));
  assert.ok(Object.keys(read).includes("Games"));
  const blank = planWorkbook(parseWorkbook(read), ctxWith());
  assert.equal(blank.ok, true, texts(blank.errors));
  assert.equal(blank.games.length, 0);
  // fill in a Games row and a Side the way a person would, and it round-trips
  const filled = new ExcelJS.Workbook();
  await filled.xlsx.load(buf);
  const gs = filled.getWorksheet("Games");
  gs.getRow(2).values = ["Cup", "Ryder Cup", null, null, null, null, null, "USA", "Europe", null, 1, 0.5];
  const ps = filled.getWorksheet("Players");
  [["Group 1", "9:00 AM", 1, "Ann", "Able", 4, null, null, null, "USA"], ["Group 1", null, null, "Bob", "Best", 10, null, null, null, "Europe"]].forEach((v, i) => {
    ps.getRow(2 + i).values = v;
  });
  const round = sheetsFromWorkbook(XLSX, XLSX.read(await filled.xlsx.writeBuffer(), { type: "buffer" }));
  const p = planWorkbook(parseWorkbook(round), ctxWith());
  assert.equal(p.ok, true, texts(p.errors));
  assert.equal(p.games[0].name, "Cup");
  assert.deepEqual([p.games[0].sideA, p.games[0].sideB], [["Ann Able"], ["Bob Best"]]);
});
