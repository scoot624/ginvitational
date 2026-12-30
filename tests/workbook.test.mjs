import test from "node:test";
import assert from "node:assert/strict";
import XLSX from "xlsx";
import ExcelJS from "exceljs";
import {
  SHEET,
  TEE_COLUMNS,
  buildSettingsUpdate,
  coerceSetting,
  currentSettingValue,
  dateText,
  excelSerialToIso,
  parseWorkbook,
  planWorkbook,
  playersSheetName,
  readDateValue,
  readHandicap,
} from "../src/lib/workbook.js";
import { SETTINGS, settingFor, workbookSettings } from "../src/lib/settingsRegistry.js";
import { sheetsFromWorkbook } from "../src/features/import/readWorkbook.js";
import { buildWorkbookBuffer } from "../src/features/import/workbookTemplate.js";

const emptyCtx = (over = {}) => ({
  appSettings: { event_name: "The Pairing Event", handicap_basis: "course", multi_game_enabled: false, multi_round_enabled: false, tagline: null, logo_data: null, drinking: null },
  rounds: [{ id: "r1", label: "Round 1", is_active: true }],
  foursomes: [],
  players: [],
  foursomePlayers: [],
  ...over,
});
// `team` is the foursome column of an old one-sheet file (and what the importer calls it)
const tee = (team, time, hole, first, last, hcp, extra = {}) => ({ team, tee_time: time, starting_hole: hole, first_name: first, last_name: last, handicap: hcp, charity: "", ...extra });
const withRows = (rows) => rows.map((r, i) => ({ _row: i + 2, ...r }));
const plan = (sheets, ctx = emptyCtx()) => planWorkbook(parseWorkbook(sheets), ctx);
const players = (rows, ctx) => plan({ Players: withRows(rows) }, ctx);
const texts = (list) => list.map((p) => p.text).join("\n");

test("which settings a workbook can carry", () => {
  const keys = workbookSettings().map((s) => s.key);
  assert.ok(keys.includes("eventName") && keys.includes("handicapBasis") && keys.includes("minDrinks"));
  assert.ok(keys.includes("showQrCode"), "a per-device choice is set on the device doing the upload");
  assert.ok(!keys.includes("logo"), "the logo is an image");
});

test("typed values are read forgivingly and checked clearly", () => {
  const yn = settingFor("multiRound");
  assert.deepEqual(coerceSetting(yn, "Yes"), { value: true });
  assert.deepEqual(coerceSetting(yn, " no "), { value: false });
  assert.deepEqual(coerceSetting(yn, true), { value: true });
  assert.deepEqual(coerceSetting(yn, "Show"), { value: true });
  assert.deepEqual(coerceSetting(yn, "hide"), { value: false });
  assert.deepEqual(coerceSetting(yn, "Enabled"), { value: true });
  assert.deepEqual(coerceSetting(yn, ""), { skip: true });
  assert.match(coerceSetting(yn, "Banana").error, /"Banana" isn't one of Yes, No, Show or Hide/);

  const n = settingFor("minDrinks");
  assert.deepEqual(coerceSetting(n, 6), { value: 6 });
  assert.deepEqual(coerceSetting(n, "6"), { value: 6 });
  assert.match(coerceSetting(n, 100).error, /0 to 99/);
  assert.match(coerceSetting(n, 2.5).error, /whole number/);

  const l = settingFor("handicapBasis");
  assert.deepEqual(coerceSetting(l, "Field-Relative"), { value: "field_relative" });
  assert.deepEqual(coerceSetting(l, "field relative"), { value: "field_relative" });
  assert.deepEqual(coerceSetting(l, "COURSE HANDICAP"), { value: "course" });
  assert.match(coerceSetting(l, "gross").error, /Course Handicap, Field-Relative/);

  const t = settingFor("tagline");
  assert.deepEqual(coerceSetting(t, "Birdies"), { value: "Birdies" });
  assert.deepEqual(coerceSetting(t, "(none)"), { value: "" });
  assert.deepEqual(coerceSetting(settingFor("eventName"), "(none)"), { value: "(none)" }); // only the tagline can be cleared
});

test("Excel dates are read as dates and shown as dates", () => {
  assert.equal(excelSerialToIso(46207), "2026-07-04");
  assert.equal(readDateValue(46207), "2026-07-04");
  assert.equal(readDateValue("46207"), "2026-07-04");
  assert.equal(readDateValue("2026-07-04"), "2026-07-04");
  assert.equal(readDateValue("7/4/2026"), "2026-07-04");
  assert.equal(readDateValue(new Date(2026, 6, 4)), "2026-07-04");
  assert.equal(readDateValue("next Tuesday"), null);
  assert.equal(readDateValue(12), null); // a small number is not a date
  assert.equal(dateText("2026-07-04"), "July 4, 2026");
  const date = { key: "d", label: "D", type: "date", allowed: null, storage: {} };
  assert.deepEqual(coerceSetting(date, 46207), { value: "2026-07-04" });
  assert.match(coerceSetting(date, "soon").error, /isn't a date/);
});

test("current values, including defaults and the Drinking Mode JSON", () => {
  const app = { event_name: null, tagline: null, handicap_basis: "field_relative", drinking: { enabled: true, minDrinks: 9 } };
  assert.equal(currentSettingValue(settingFor("eventName"), app), "The Ginvitational");
  assert.equal(currentSettingValue(settingFor("tagline"), app), "Drink Good. Play Good. Do Good.");
  assert.equal(currentSettingValue(settingFor("tagline"), { tagline: "" }), "");
  assert.equal(currentSettingValue(settingFor("handicapBasis"), app), "field_relative");
  assert.equal(currentSettingValue(settingFor("drinkingEnabled"), app), true);
  assert.equal(currentSettingValue(settingFor("minDrinks"), app), 9);
  assert.equal(currentSettingValue(settingFor("maxDrinks"), app), 3);
});

test("buildSettingsUpdate writes columns and merges the Drinking Mode fields, and leaves per-device settings out", () => {
  const app = { drinking: { enabled: true, variant: "credit", minDrinks: 4, creditPerDrink: 1, maxDrinks: 3 } };
  const u = buildSettingsUpdate(
    [
      { key: "eventName", to: "Spring Open" },
      { key: "handicapBasis", to: "field_relative" },
      { key: "maxDrinks", to: 5 },
      { key: "showQrCode", to: false },
    ],
    app
  );
  assert.deepEqual(u, { event_name: "Spring Open", handicap_basis: "field_relative", drinking: { enabled: true, variant: "credit", minDrinks: 4, creditPerDrink: 1, maxDrinks: 5 } });
});

// ------------------------------------------------------------------------------------------------ Settings sheet

test("a Settings sheet turns into changes: blanks leave a setting alone, and a value already set isn't a change", () => {
  const sheets = {
    Settings: withRows([
      { section: "Event", setting: "Event Name", value: "Spring Open" },
      { setting: "Tagline", value: "" }, // blank: leave alone
      { setting: "  handicap   BASIS ", value: "Field-Relative" }, // capitals and extra spaces don't matter
      { key: "multiGame", value: "No" }, // already off
      { setting: "Minimum drinks each player should reach", value: 7 },
    ]),
  };
  const p = plan(sheets);
  assert.deepEqual(p.settingChanges.map((c) => [c.key, c.fromText, c.toText]), [["eventName", "The Pairing Event", "Spring Open"], ["handicapBasis", "Course Handicap", "Field-Relative"], ["minDrinks", "4", "7"]]);
  assert.ok(p.ok);
});

test("a setting the app doesn't have yet is ignored with a note, and a date is shown as a date", () => {
  const p = plan({
    Settings: withRows([
      { setting: "Event Date", value: 46207 },
      { setting: "Course", value: "Manufacturers" },
      { setting: "Tee Sheet Layout", value: "" }, // nothing typed: nothing to say
    ]),
  });
  assert.deepEqual(p.warnings.map((w) => w.text), ["Not available yet: Event Date (July 4, 2026) (ignored).", "Not available yet: Course (ignored)."]);
  assert.equal(p.settingChanges.length, 0);
  assert.ok(p.ok);
});

test("rows that look like a PIN or password are never read", () => {
  const p = plan({ Settings: withRows([{ setting: "Admin PIN", value: "112020" }, { setting: "Scoreboard password", value: "x" }, { setting: "Event Name", value: "Spring Open" }]) });
  assert.deepEqual(p.settingChanges.map((c) => c.key), ["eventName"]);
  assert.equal(p.warnings.filter((w) => /looks like a PIN or password/.test(w.text)).length, 2);
  assert.ok(!texts(p.problems).includes("112020"));
});

test("a bad setting value is an error that blocks applying", () => {
  const p = plan({ Settings: withRows([{ setting: "Enable multiple games for this event", value: "Banana" }, { key: "minDrinks", value: 500 }]) });
  assert.equal(p.ok, false);
  assert.equal(p.errors.length, 2);
  assert.match(p.errors[0].text, /Banana/);
  assert.equal(p.errors[0].row, 2);
});

test("Show / Hide works for a yes-or-no setting, and a per-device setting is marked as such", () => {
  const p = plan({ Settings: withRows([{ setting: "Show QR Code", value: "Hide" }]) }); // matched by another name
  assert.deepEqual(p.settingChanges.map((c) => [c.key, c.toText, c.device]), [["showQrCode", "No", true]]);
});

test("a setting whose database column doesn't exist yet can't be applied", () => {
  const ctx = emptyCtx();
  delete ctx.appSettings.drinking;
  delete ctx.appSettings.tagline;
  const p = plan({ Settings: withRows([{ key: "minDrinks", value: 7 }, { key: "tagline", value: "Hi" }]) }, ctx);
  assert.equal(p.ok, false);
  assert.equal(p.errors.length, 2);
  assert.match(p.errors[0].text, /one-time database change/);
});

// ------------------------------------------------------------------------------------------------ Rounds

test("rounds: added by label, existing ones kept, one marked active; skipped when multiple rounds is off", () => {
  const sheets = {
    Settings: withRows([{ key: "multiRound", value: "Yes" }]),
    Rounds: withRows([{ round: "Round 1", active: "" }, { round: "Saturday", active: "Yes" }, { round: "Sunday", active: "" }, { round: "sunday", active: "" }]),
  };
  const p = plan(sheets);
  assert.deepEqual(p.roundsToAdd, ["Saturday", "Sunday"]);
  assert.equal(p.activeRoundLabel, "Saturday");
  assert.ok(p.problems.some((x) => /listed more than once/.test(x.text)));

  const off = plan({ Rounds: withRows([{ round: "Saturday" }]) });
  assert.deepEqual(off.roundsToAdd, []);
  assert.ok(off.problems.some((x) => /multiple rounds is off/.test(x.text)));

  assert.equal(plan({ Rounds: withRows([{ round: "A", active: "Yes" }, { round: "B", active: "Yes" }]) }).ok, false);
});

// ------------------------------------------------------------------------------------------------ Players sheet

test("which sheet holds the players", () => {
  assert.equal(playersSheetName(["Players", "Settings", "Games", "Course", "Instructions", "Lists"]), "Players");
  assert.equal(playersSheetName(["Settings", "players"]), "players");
  assert.equal(playersSheetName(["Settings", "Tee Sheet"]), "Tee Sheet"); // the name the first template used
  assert.equal(playersSheetName(["Sheet1"]), "Sheet1"); // an old one-sheet file, whatever it is called
  assert.equal(playersSheetName(["Roster", "Settings"]), "Roster");
  assert.equal(playersSheetName(["Games", "Course", "Instructions", "Lists", "Settings"]), null); // nothing but the other sheets
  assert.equal(playersSheetName(["Settings", "How to fill this in"]), null);
});

test("players: foursomes, codes and the round they belong to", () => {
  const p = players([
    tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12, { code: "birdie" }),
    tee("Group 1", "", "", "Bob", "Best", 18),
    tee("Group 2", "9:12 AM", 1, "Eli", "Ellis", 9),
    tee("", "", "", "Solo", "Player", 5),
  ]);
  assert.ok(p.ok);
  const [g1, g2] = p.tee[0].groups;
  assert.equal(g1.code, "BIRDIE");
  assert.equal(g1.players.length, 2);
  assert.equal(g2.code, null); // random
  assert.equal(p.counts.newGroups, 2);
  assert.equal(p.counts.newPlayers, 4);
  assert.ok(p.warnings.some((w) => w.row === 5 && /Solo Player has no Foursome/.test(w.text)));
  assert.equal(p.nothingToDo, false);
});

test("a Foursome column is the foursome; next to it, Team and Tee are columns the app doesn't use yet", () => {
  const rows = withRows([
    { foursome: "Group 1", team: "Reds", tee: "Blue", tee_time: "9:00 AM", starting_hole: 1, first_name: "Ann", last_name: "Able", handicap: 12 },
    { foursome: "Group 1", team: "Reds", tee: "", tee_time: "", starting_hole: "", first_name: "Bob", last_name: "Best", handicap: 18 },
    { foursome: "Group 2", team: "Blues", tee: "", tee_time: "9:12 AM", starting_hole: 1, first_name: "Cy", last_name: "Cole", handicap: 4, mood: "happy" },
  ]);
  const p = plan({ Players: rows });
  assert.ok(p.ok);
  assert.deepEqual(p.tee[0].groups.map((g) => g.name), ["Group 1", "Group 2"]); // the foursome, not the team
  assert.ok(p.warnings.some((w) => /The Team column isn't used yet \(ignored\)/.test(w.text)));
  assert.ok(p.warnings.some((w) => /The Tee column isn't used yet \(ignored\)/.test(w.text)));
  assert.ok(p.warnings.some((w) => /"mood" column isn't used/.test(w.text)));
  // the old one-sheet file: Team IS the foursome, and there is no warning about it
  const old = players([tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12)]);
  assert.ok(old.ok);
  assert.ok(!old.warnings.some((w) => /Team column/.test(w.text)));
});

test("a missing required column is an error that names the column", () => {
  const rows = withRows([{ foursome: "G1", tee_time: "9:00 AM", first_name: "Ann", last_name: "Able" }]);
  const p = plan({ Players: rows });
  assert.equal(p.ok, false);
  assert.match(p.errors[0].text, /The Players sheet is missing the column: Starting Hole/);
  const two = plan({ Players: withRows([{ first_name: "Ann", last_name: "Able", starting_hole: 1 }]) });
  assert.match(two.errors[0].text, /missing the columns: Foursome, Tee Time/);
  // a sheet with the right columns but no players is fine (a file that only sets settings)
  const headersOnly = Object.assign([], { headers: ["foursome", "tee_time"] });
  assert.ok(plan({ Players: headersOnly, Settings: withRows([{ setting: "Event Name", value: "X" }]) }).ok);
});

test("row checks: a missing value, a starting hole outside 1 to 18, a time that isn't a time, a duplicate name", () => {
  const p = players([
    tee("Group 1", "9:00 AM", 19, "Ann", "Able", 12),
    tee("Group 1", "", "", "Bob", "", 18), // no last name
    tee("Group 2", "", 1, "Cy", "Cole", 4), // no tee time
    tee("Group 3", "later", 1, "Di", "Dunn", 8), // not a time
    tee("Group 4", "9:36 AM", "", "Eli", "Ellis", 9), // no starting hole
    tee("Group 4", "", "", "Ann", "Able", 12), // Ann again
  ]);
  assert.equal(p.ok, false);
  const t = texts(p.errors);
  for (const re of [/Starting hole must be 1 to 18/, /Last name is missing/, /Tee time is missing for foursome "Group 2"/, /Tee time "later" for foursome "Group 3" isn't a time/, /Starting hole is missing for foursome "Group 4"/, /Ann Able is listed more than once \(first on row 2\)/]) assert.match(t, re);
  assert.equal(p.errors.find((e) => /Starting hole must be/.test(e.text)).row, 2);
});

test("warnings that don't block: a foursome without 4 players, handicaps that look wrong", () => {
  const p = players([
    tee("Group 1", "9:00 AM", 1, "Ann", "Able", 80),
    tee("Group 1", "", "", "Bob", "Best", -12),
    tee("Group 1", "", "", "Cy", "Cole", "abc"),
    tee("Group 1", "", "", "Di", "Dunn", 2.5),
  ]);
  assert.ok(p.ok); // none of these stop the import
  const w = texts(p.warnings);
  assert.match(w, /Ann Able: handicap 80 is outside the usual range of -10 to 54/);
  assert.match(w, /Bob Best: handicap -12 is outside/);
  assert.match(w, /Cy Cole: handicap "abc" isn't a number, so it becomes 0/);
  assert.match(w, /Di Dunn: handicap "2.5" isn't a whole number, so it becomes 2/);
  const three = players([tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12), tee("Group 1", "", "", "Bob", "Best", 18), tee("Group 1", "", "", "Cy", "Cole", 4)]);
  assert.ok(three.ok);
  assert.match(texts(three.warnings), /Foursome "Group 1" has 3 players \(a full foursome has 4\)/);
  const four = players(["A", "B", "C", "D"].map((n, i) => tee("Group 1", i ? "" : "9:00 AM", i ? "" : 1, n, "X", 10)));
  assert.ok(!texts(four.warnings).includes("full foursome"));
});

test("handicaps: plus handicaps are negative numbers; a typed +2 is an error", () => {
  assert.deepEqual(readHandicap(""), { value: 0 });
  assert.deepEqual(readHandicap("12"), { value: 12 });
  assert.deepEqual(readHandicap(-2), { value: -2 });
  assert.deepEqual(readHandicap(54), { value: 54 });
  assert.deepEqual(readHandicap(-10), { value: -10 });
  assert.match(readHandicap("+2").error, /Type a plus handicap as a negative number, like -2/);
  assert.equal(readHandicap(80).value, 80);
  assert.ok(readHandicap(80).warn);
  const p = players([tee("G1", "9:00 AM", 1, "Ann", "Able", "+2")]);
  assert.equal(p.ok, false);
  assert.match(p.errors[0].text, /Ann Able: handicap "\+2" looks like a plus handicap/);
});

test("players against an event that already has foursomes: unchanged, moved players, new code", () => {
  const ctx = emptyCtx({
    players: [
      { id: "pa", name: "Ann Able", handicap: 12, charity: null, team_label: "Group 1" },
      { id: "pb", name: "Bob Best", handicap: 18, charity: null, team_label: "Group 1" },
    ],
    foursomes: [{ id: "f1", group_name: "Group 1", code: "AAAAAA", round_id: "r1" }, { id: "f2", group_name: "Group 2", code: "BBBBBB", round_id: "r1" }],
    foursomePlayers: [{ foursome_id: "f1", player_id: "pa" }, { foursome_id: "f1", player_id: "pb" }],
  });
  const same = [tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12), tee("Group 1", "", "", "Bob", "Best", 18)];
  assert.equal(players(same, { ...ctx, replace: false }).nothingToDo, true); // uploading it again changes nothing

  const moved = [tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12), tee("Group 2", "9:12 AM", 1, "Bob", "Best", 18, { code: "newcod" })];
  const p = players(moved, ctx);
  assert.deepEqual(p.tee[0].moves, [{ player: "Bob Best", from: "Group 1", to: "Group 2" }]);
  assert.deepEqual(p.tee[0].groups[1].codeChange, { from: "BBBBBB", to: "NEWCOD" });
  assert.equal(p.counts.codeChanges, 1);
  assert.equal(p.counts.updatedPlayers, 1);
  assert.equal(p.nothingToDo, false);
});

test("codes: wrong length, characters, duplicates and clashes are errors", () => {
  const ctx = emptyCtx({ foursomes: [{ id: "f9", group_name: "Old group", code: "TAKEN1", round_id: "r1" }] });
  const run = (...codes) => players(codes.map((c, i) => tee(`G${i + 1}`, "9:00 AM", 1, `P${i}`, "X", 10, { code: c })), ctx);
  assert.match(run("ABC").errors[0].text, /exactly 6/);
  assert.match(run("AB-123").errors[0].text, /exactly 6/);
  assert.match(run("TAKEN1").errors[0].text, /already used by "Old group"/);
  assert.match(run("SAME12", "same12").errors[0].text, /used by both/);
  assert.ok(run("SAME12", "OTHER2").ok);
});

test("Replace: the round's existing foursomes are cleared first, so their codes are free to reuse and nothing is 'unchanged'", () => {
  const ctx = emptyCtx({
    players: [{ id: "pa", name: "Ann Able", handicap: 12, charity: null, team_label: "Group 1" }],
    foursomes: [{ id: "f1", group_name: "Group 1", code: "AAAAAA", round_id: "r1" }],
    foursomePlayers: [{ foursome_id: "f1", player_id: "pa" }],
  });
  const rows = [tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12, { code: "AAAAAA" })];
  const keep = players(rows, { ...ctx, replace: false });
  assert.equal(keep.nothingToDo, true);
  const replacing = players(rows, { ...ctx, replace: true });
  assert.ok(replacing.ok); // the code is its own old code, which is cleared first
  assert.equal(replacing.nothingToDo, false);
  assert.equal(replacing.replace, true);
  assert.equal(replacing.tee[0].clearing, 1);
  assert.equal(replacing.tee[0].groups[0].newGroup, true);
});

test("the Round column: needs multiple rounds, must name a real round, blank = the chosen round", () => {
  const settings = withRows([{ key: "multiRound", value: "Yes" }]);
  const rounds = withRows([{ round: "Saturday", active: "Yes" }, { round: "Sunday" }]);
  const sheet = withRows([tee("G1", "9:00 AM", 1, "Ann", "Able", 12, { round: "Sunday" }), tee("G2", "9:00 AM", 1, "Bob", "Best", 12), tee("G3", "9:00 AM", 1, "Cy", "Cole", 12, { round: "Monday" })]);
  const p = plan({ Settings: settings, Rounds: rounds, Players: sheet });
  assert.equal(p.ok, false);
  assert.match(p.errors[0].text, /Round "Monday" isn't in the Rounds sheet/);
  assert.deepEqual(p.tee.map((t) => [t.roundLabel, t.groups.map((g) => g.name)]), [["Sunday", ["G1"]], ["Saturday", ["G2"]]]);

  // the round picked on the screen takes the rows with no Round value
  const picked = planWorkbook(parseWorkbook({ Settings: settings, Rounds: rounds, Players: withRows([tee("G2", "9:00 AM", 1, "Bob", "Best", 12)]) }), { ...emptyCtx(), defaultRoundLabel: "Sunday" });
  assert.deepEqual(picked.tee.map((t) => t.roundLabel), ["Sunday"]);

  const off = players([tee("G1", "9:00 AM", 1, "Ann", "Able", 12, { round: "Sunday" })]);
  assert.ok(off.ok);
  assert.equal(off.tee[0].roundLabel, "Round 1");
  assert.ok(off.problems.some((x) => /Round column was ignored/.test(x.text)));
});

test("a file with no Players sheet and no Settings sheet has nothing to import", () => {
  const p = plan({ Notes: withRows([{ a: 1 }]) });
  assert.equal(p.ok, false); // an unknown first sheet is read as the players sheet, as it always was, and its columns are missing
  assert.match(p.errors[0].text, /The Notes sheet is missing the columns: Foursome, Tee Time, Starting Hole, First Name, Last Name/);
  const none = plan({ Games: [], Course: [] });
  assert.equal(none.ok, false);
  assert.match(none.errors[0].text, /no Players sheet, Settings sheet or Games sheet/);
});

test("an old one-sheet file (Team as the foursome) reads exactly as before, whatever its sheet is called", () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Team", "Tee Time", "Starting Hole", "First Name", "Last Name", "Handicap", "Charity"],
    ["Group 1", "9:00 AM", 1, "Ann", "Able", 12, ""],
    ["Group 1", "", "", "Bob", "Best", 18, ""],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const sheets = sheetsFromWorkbook(XLSX, wb);
  assert.deepEqual(sheets.Sheet1.headers, ["team", "tee_time", "starting_hole", "first_name", "last_name", "handicap", "charity"]);
  const p = planWorkbook(parseWorkbook(sheets), emptyCtx());
  assert.equal(p.ok, true);
  assert.equal(p.tee[0].rows.length, 2);
  assert.equal(p.tee[0].groups[0].name, "Group 1");
  assert.equal(p.counts.newPlayers, 2);
});

// ------------------------------------------------------------------------------------------------ the template

test("the template is built from the settings list, Players first, and reads back as 'nothing to change'", async () => {
  const buffer = await buildWorkbookBuffer();
  const wb = XLSX.read(buffer, { type: "buffer" });
  assert.deepEqual(wb.SheetNames, [SHEET.players, SHEET.settings, SHEET.rounds, SHEET.games, SHEET.guide]); // Players is the first sheet

  const sheets = sheetsFromWorkbook(XLSX, wb);
  assert.deepEqual(Object.keys(sheets), [SHEET.players, SHEET.settings, SHEET.rounds, SHEET.games]); // the guide is skipped
  assert.deepEqual(sheets[SHEET.settings].map((r) => r.key), workbookSettings().map((s) => s.key));
  assert.deepEqual(XLSX.utils.sheet_to_json(wb.Sheets[SHEET.players], { header: 1 })[0], TEE_COLUMNS.map(([h]) => h));
  assert.deepEqual(sheets[SHEET.players].headers, TEE_COLUMNS.map(([, k]) => k));
  assert.equal(sheets[SHEET.players].length, 0); // the blank rows hold no values, so nothing reads as a row
  assert.equal(sheets[SHEET.rounds].length, 0);

  const p = planWorkbook(parseWorkbook(sheets), emptyCtx());
  assert.deepEqual(p.problems, []);
  assert.equal(p.nothingToDo, true);

  // yes/no, list and number settings have drop-downs and limits in place
  const x = new ExcelJS.Workbook();
  await x.xlsx.load(buffer);
  const sheet = x.getWorksheet(SHEET.settings);
  const rowOf = (key) => sheet.getRows(2, workbookSettings().length).find((r) => r.getCell(7).value === key);
  assert.equal(rowOf("multiRound").getCell(3).dataValidation.type, "list");
  assert.match(rowOf("handicapBasis").getCell(3).dataValidation.formulae[0], /Course Handicap,Field-Relative/);
  assert.deepEqual(rowOf("minDrinks").getCell(3).dataValidation.formulae, [0, 99]);
  assert.match(String(rowOf("showQrCode").getCell(6).value), /Saved on the device that does the upload/);
  assert.equal(x.getWorksheet(SHEET.players).getCell("H2").dataValidation.type, "textLength");
});

test("a setting added to the list appears in the template by itself", async () => {
  SETTINGS.push({ key: "testClock", label: "Show the clock", section: "Testing", type: "yesno", allowed: null, default: true, note: "Only a test.", scope: "event", storage: { kind: "column", column: "show_clock", since: "base" } });
  try {
    const wb = XLSX.read(await buildWorkbookBuffer(), { type: "buffer" });
    const rows = sheetsFromWorkbook(XLSX, wb)[SHEET.settings];
    assert.ok(rows.some((r) => r.key === "testClock" && r.setting === "Show the clock" && r.default === "Yes" && r.allowed_values === "Yes or No"));
  } finally {
    SETTINGS.pop();
  }
});

test("a filled-in workbook: players first sheet, settings, two rounds, foursomes with codes across both days", async () => {
  const x = new ExcelJS.Workbook();
  await x.xlsx.load(await buildWorkbookBuffer());
  const set = (sheetName, find, col, value) => {
    const sh = x.getWorksheet(sheetName);
    for (const r of sh.getRows(2, 80)) if (find(r)) return void (r.getCell(col).value = value);
    throw new Error("row not found");
  };
  const byKey = (k) => (r) => r.getCell(7).value === k;
  set(SHEET.settings, byKey("eventName"), 3, "Spring Open");
  set(SHEET.settings, byKey("handicapBasis"), 3, "Field-Relative");
  set(SHEET.settings, byKey("multiRound"), 3, "Yes");
  set(SHEET.settings, byKey("drinkingEnabled"), 3, "Yes");
  set(SHEET.settings, byKey("drinkingVariant"), 3, "Stroke Credit");
  set(SHEET.settings, byKey("maxDrinks"), 3, 4);
  const rounds = x.getWorksheet(SHEET.rounds);
  rounds.getCell("A2").value = "Saturday";
  rounds.getCell("B2").value = "Yes";
  rounds.getCell("A3").value = "Sunday";
  const ts = x.getWorksheet(SHEET.players);
  const put = (n, v) => v.forEach((val, i) => (ts.getCell(n, i + 1).value = val));
  put(2, ["Group 1", "9:00 AM", 1, "Ann", "Able", 12, "", "BIRDIE", "Saturday"]);
  put(3, ["Group 1", "", "", "Bob", "Best", 18, "", "", "Saturday"]);
  put(4, ["Group 1", "9:30 AM", 1, "Ann", "Able", 12, "", "EAGLE1", "Sunday"]);
  put(5, ["Group 1", "", "", "Bob", "Best", 18, "", "", "Sunday"]);

  const wb = XLSX.read(await x.xlsx.writeBuffer(), { type: "buffer" });
  const p = planWorkbook(parseWorkbook(sheetsFromWorkbook(XLSX, wb)), emptyCtx());
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.settingChanges.map((c) => [c.key, c.to]), [
    ["eventName", "Spring Open"],
    ["handicapBasis", "field_relative"],
    ["multiRound", true],
    ["drinkingEnabled", true],
    ["drinkingVariant", "credit"],
    ["maxDrinks", 4],
  ]);
  assert.deepEqual(p.roundsToAdd, ["Saturday", "Sunday"]);
  assert.equal(p.activeRoundLabel, "Saturday");
  // the active round (Saturday) is applied last, so players' team labels end up matching it
  assert.deepEqual(p.tee.map((t) => [t.roundLabel, t.groups[0].code]), [["Sunday", "EAGLE1"], ["Saturday", "BIRDIE"]]);
  assert.equal(p.counts.newPlayers, 2); // the same two people play both days
  assert.equal(p.counts.groups, 2);
});

test("a two-day workbook uploaded again changes nothing, even though players are in different foursomes each day", () => {
  const ctx = emptyCtx({
    appSettings: { event_name: "X", handicap_basis: "course", multi_game_enabled: false, multi_round_enabled: true, tagline: null, logo_data: null, drinking: null },
    rounds: [{ id: "r1", label: "Saturday", is_active: true }, { id: "r2", label: "Sunday", is_active: false }],
    players: [
      { id: "pa", name: "Ann Able", handicap: 12, charity: null, team_label: "Group 1" },
      { id: "pb", name: "Bob Best", handicap: 18, charity: null, team_label: "Group 1" },
    ],
    foursomes: [{ id: "f1", group_name: "Group 1", code: "AAAAAA", round_id: "r1" }, { id: "f2", group_name: "Group 2", code: "BBBBBB", round_id: "r2" }],
    foursomePlayers: [{ foursome_id: "f1", player_id: "pa" }, { foursome_id: "f1", player_id: "pb" }, { foursome_id: "f2", player_id: "pa" }, { foursome_id: "f2", player_id: "pb" }],
  });
  const sheet = [
    tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12, { round: "Saturday" }),
    tee("Group 1", "", "", "Bob", "Best", 18, { round: "Saturday" }),
    tee("Group 2", "10:00 AM", 1, "Ann", "Able", 12, { round: "Sunday" }),
    tee("Group 2", "", "", "Bob", "Best", 18, { round: "Sunday" }),
  ];
  const p = players(sheet, ctx);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.tee.map((t) => t.roundLabel), ["Sunday", "Saturday"]);
  assert.equal(p.counts.updatedPlayers, 0);
  assert.equal(p.nothingToDo, true);
});

test("a player with different details in different rounds is compared with how they end up (the active round is last)", () => {
  const ctx = emptyCtx({
    appSettings: { event_name: "X", handicap_basis: "course", multi_game_enabled: false, multi_round_enabled: true, tagline: null, logo_data: null, drinking: null },
    rounds: [{ id: "r1", label: "Saturday", is_active: true }, { id: "r2", label: "Sunday", is_active: false }],
    players: [{ id: "pa", name: "Ann Able", handicap: 12, charity: "Food Bank", team_label: "Group 1" }],
    foursomes: [{ id: "f1", group_name: "Group 1", code: "AAAAAA", round_id: "r1" }, { id: "f2", group_name: "Group 9", code: "BBBBBB", round_id: "r2" }],
    foursomePlayers: [{ foursome_id: "f1", player_id: "pa" }, { foursome_id: "f2", player_id: "pa" }],
  });
  const p = players(
    [tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12, { round: "Saturday", charity: "Food Bank" }), tee("Group 9", "10:00 AM", 1, "Ann", "Able", 12, { round: "Sunday", charity: "" })],
    ctx
  );
  assert.equal(p.counts.updatedPlayers, 0);
  assert.equal(p.nothingToDo, true);
});
