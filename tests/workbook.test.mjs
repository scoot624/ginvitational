import test from "node:test";
import assert from "node:assert/strict";
import XLSX from "xlsx";
import ExcelJS from "exceljs";
import { SHEET, TEE_COLUMNS, buildSettingsUpdate, coerceSetting, currentSettingValue, parseWorkbook, planWorkbook, readHandicap, teeSheetName } from "../src/lib/workbook.js";
import { SETTINGS, settingFor, workbookSettings } from "../src/lib/settingsRegistry.js";
import { sheetsFromWorkbook } from "../src/features/import/readWorkbook.js";
import { buildWorkbookBuffer } from "../src/features/import/workbookTemplate.js";

const R = (n, obj) => ({ _row: n, ...obj });
const emptyCtx = (over = {}) => ({
  appSettings: { event_name: "The Pairing Event", handicap_basis: "course", multi_game_enabled: false, multi_round_enabled: false, tagline: null, logo_data: null, drinking: null },
  rounds: [{ id: "r1", label: "Round 1", is_active: true }],
  foursomes: [],
  players: [],
  foursomePlayers: [],
  ...over,
});
const tee = (team, time, hole, first, last, hcp, extra = {}) => ({ team, tee_time: time, starting_hole: hole, first_name: first, last_name: last, handicap: hcp, charity: "", ...extra });
const withRows = (rows) => rows.map((r, i) => ({ _row: i + 2, ...r }));

test("which settings a workbook can carry", () => {
  const keys = workbookSettings().map((s) => s.key);
  assert.ok(keys.includes("eventName") && keys.includes("handicapBasis") && keys.includes("minDrinks"));
  assert.ok(!keys.includes("showQrCode"), "the QR choice is per device, so not in a workbook");
  assert.ok(!keys.includes("logo"), "the logo is an image");
});

test("typed values are read forgivingly and checked clearly", () => {
  const yn = settingFor("multiRound");
  assert.deepEqual(coerceSetting(yn, "Yes"), { value: true });
  assert.deepEqual(coerceSetting(yn, " no "), { value: false });
  assert.deepEqual(coerceSetting(yn, true), { value: true });
  assert.deepEqual(coerceSetting(yn, ""), { skip: true });
  assert.match(coerceSetting(yn, "maybe").error, /isn't Yes or No/);

  const n = settingFor("minDrinks");
  assert.deepEqual(coerceSetting(n, 6), { value: 6 });
  assert.deepEqual(coerceSetting(n, "6"), { value: 6 });
  assert.match(coerceSetting(n, 100).error, /0 to 99/);
  assert.match(coerceSetting(n, 2.5).error, /whole number/);

  const l = settingFor("handicapBasis");
  assert.deepEqual(coerceSetting(l, "Field-Relative"), { value: "field_relative" });
  assert.deepEqual(coerceSetting(l, "field relative"), { value: "field_relative" });
  assert.deepEqual(coerceSetting(l, "field_relative"), { value: "field_relative" });
  assert.deepEqual(coerceSetting(l, "COURSE HANDICAP"), { value: "course" });
  assert.match(coerceSetting(l, "gross").error, /Course Handicap, Field-Relative/);

  const t = settingFor("tagline");
  assert.deepEqual(coerceSetting(t, "Birdies"), { value: "Birdies" });
  assert.deepEqual(coerceSetting(t, "(none)"), { value: "" });
  assert.deepEqual(coerceSetting(settingFor("eventName"), "(none)"), { value: "(none)" }); // only the tagline can be cleared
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

test("buildSettingsUpdate writes columns and merges the Drinking Mode fields", () => {
  const app = { drinking: { enabled: true, variant: "credit", minDrinks: 4, creditPerDrink: 1, maxDrinks: 3 } };
  const u = buildSettingsUpdate(
    [
      { key: "eventName", to: "Spring Open" },
      { key: "handicapBasis", to: "field_relative" },
      { key: "maxDrinks", to: 5 },
    ],
    app
  );
  assert.deepEqual(u, { event_name: "Spring Open", handicap_basis: "field_relative", drinking: { enabled: true, variant: "credit", minDrinks: 4, creditPerDrink: 1, maxDrinks: 5 } });
});

test("a settings sheet turns into changes, ignoring blanks and values that are already set", () => {
  const sheets = {
    Settings: withRows([
      { key: "eventName", value: "Spring Open" },
      { key: "tagline", value: "" },
      { key: "handicapBasis", value: "Field-Relative" },
      { key: "multiGame", value: "No" }, // already off
      { setting: "Minimum drinks each player should reach", value: 7 }, // matched by its label
      { key: "mystery", value: "x" },
    ]),
  };
  const parsed = parseWorkbook(sheets);
  assert.equal(parsed.settings.length, 4); // the blank tagline is skipped
  const plan = planWorkbook(parsed, emptyCtx());
  assert.deepEqual(plan.settingChanges.map((c) => [c.key, c.to]), [["eventName", "Spring Open"], ["handicapBasis", "field_relative"], ["minDrinks", 7]]);
  assert.ok(plan.problems.some((p) => p.level === "warn" && /mystery/.test(p.text)));
  assert.ok(plan.ok);
});

test("a bad setting value is an error that blocks applying", () => {
  const parsed = parseWorkbook({ Settings: withRows([{ key: "minDrinks", value: 500 }, { key: "multiRound", value: "perhaps" }]) });
  const plan = planWorkbook(parsed, emptyCtx());
  assert.equal(plan.ok, false);
  assert.equal(plan.errors.length, 2);
  assert.match(plan.errors[0].text, /0 to 99/);
});

test("a setting whose database column doesn't exist yet can't be applied", () => {
  const ctx = emptyCtx();
  delete ctx.appSettings.drinking;
  delete ctx.appSettings.tagline;
  const plan = planWorkbook(parseWorkbook({ Settings: withRows([{ key: "minDrinks", value: 7 }, { key: "tagline", value: "Hi" }]) }), ctx);
  assert.equal(plan.ok, false);
  assert.equal(plan.errors.length, 2);
  assert.match(plan.errors[0].text, /one-time database change/);
});

test("rounds: added by label, existing ones kept, one marked active; skipped when multiple rounds is off", () => {
  const sheets = {
    Settings: withRows([{ key: "multiRound", value: "Yes" }]),
    Rounds: withRows([{ round: "Round 1", active: "" }, { round: "Saturday", active: "Yes" }, { round: "Sunday", active: "" }, { round: "sunday", active: "" }]),
  };
  const plan = planWorkbook(parseWorkbook(sheets), emptyCtx());
  assert.deepEqual(plan.roundsToAdd, ["Saturday", "Sunday"]);
  assert.equal(plan.activeRoundLabel, "Saturday");
  assert.ok(plan.problems.some((p) => /listed more than once/.test(p.text)));

  const off = planWorkbook(parseWorkbook({ Rounds: withRows([{ round: "Saturday" }]) }), emptyCtx());
  assert.deepEqual(off.roundsToAdd, []);
  assert.ok(off.problems.some((p) => /multiple rounds is off/.test(p.text)));

  const two = planWorkbook(parseWorkbook({ Rounds: withRows([{ round: "A", active: "Yes" }, { round: "B", active: "Yes" }]) }), emptyCtx());
  assert.equal(two.ok, false);
});

test("tee sheet: groups, players, codes and the round they belong to", () => {
  const rows = withRows([
    tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12, { code: "birdie" }),
    tee("Group 1", "", "", "Bob", "Best", 18),
    tee("Group 2", "9:12 AM", 1, "Eli", "Ellis", 9),
    tee("", "", "", "Solo", "Player", 5),
  ]);
  const plan = planWorkbook(parseWorkbook({ "Tee Sheet": rows }), emptyCtx());
  assert.ok(plan.ok);
  assert.equal(plan.tee.length, 1);
  assert.equal(plan.tee[0].roundLabel, "Round 1");
  const [g1, g2] = plan.tee[0].groups;
  assert.equal(g1.code, "BIRDIE");
  assert.equal(g1.players.length, 2);
  assert.equal(g2.code, null); // random
  assert.equal(plan.counts.newGroups, 2);
  assert.equal(plan.counts.newPlayers, 4);
  assert.ok(plan.problems.some((p) => /Solo Player has no Team/.test(p.text)));
  assert.equal(plan.nothingToDo, false);
});

test("codes: wrong length, characters, duplicates and clashes are errors", () => {
  const ctx = emptyCtx({ foursomes: [{ id: "f9", group_name: "Old group", code: "TAKEN1", round_id: "r1" }] });
  const run = (...codes) =>
    planWorkbook(
      parseWorkbook({ "Tee Sheet": withRows(codes.map((c, i) => tee(`G${i + 1}`, "9:00 AM", 1, `P${i}`, "X", 10, { code: c }))) }),
      ctx
    );
  assert.match(run("ABC").errors[0].text, /exactly 6/);
  assert.match(run("AB-123").errors[0].text, /exactly 6/);
  assert.match(run("ABCDEFG").errors[0].text, /exactly 6/);
  assert.match(run("TAKEN1").errors[0].text, /already used by "Old group"/);
  assert.match(run("SAME12", "same12").errors[0].text, /used by both/);
  assert.ok(run("SAME12", "OTHER2").ok);
});

test("tee sheet against an event that already has groups: unchanged, moved players, new code", () => {
  const ctx = emptyCtx({
    players: [
      { id: "pa", name: "Ann Able", handicap: 12, charity: null, team_label: "Group 1" },
      { id: "pb", name: "Bob Best", handicap: 18, charity: null, team_label: "Group 1" },
    ],
    foursomes: [
      { id: "f1", group_name: "Group 1", code: "AAAAAA", round_id: "r1" },
      { id: "f2", group_name: "Group 2", code: "BBBBBB", round_id: "r1" },
    ],
    foursomePlayers: [{ foursome_id: "f1", player_id: "pa" }, { foursome_id: "f1", player_id: "pb" }],
  });
  const same = withRows([tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12), tee("Group 1", "", "", "Bob", "Best", 18)]);
  assert.equal(planWorkbook(parseWorkbook({ "Tee Sheet": same }), ctx).nothingToDo, true); // uploading it again changes nothing

  const moved = withRows([tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12), tee("Group 2", "9:12 AM", 1, "Bob", "Best", 18, { code: "newcod" })]);
  const plan = planWorkbook(parseWorkbook({ "Tee Sheet": moved }), ctx);
  assert.deepEqual(plan.tee[0].moves, [{ player: "Bob Best", from: "Group 1", to: "Group 2" }]);
  assert.deepEqual(plan.tee[0].groups[1].codeChange, { from: "BBBBBB", to: "NEWCOD" });
  assert.equal(plan.counts.codeChanges, 1);
  assert.equal(plan.counts.updatedPlayers, 1); // Bob's team label changes with the move
  assert.equal(plan.nothingToDo, false);

  const twice = planWorkbook(parseWorkbook({ "Tee Sheet": withRows([tee("Group 1", "", "", "Ann", "Able", 12), tee("Group 2", "", "", "Ann", "Able", 12)]) }), ctx);
  assert.equal(twice.ok, false);
  assert.match(twice.errors[0].text, /in two groups/);
});

test("the Round column: needs multiple rounds, must name a real round, blank = the active one", () => {
  const settings = withRows([{ key: "multiRound", value: "Yes" }]);
  const rounds = withRows([{ round: "Saturday", active: "Yes" }, { round: "Sunday" }]);
  const sheet = withRows([tee("G1", "9:00 AM", 1, "Ann", "Able", 12, { round: "Sunday" }), tee("G2", "9:00 AM", 1, "Bob", "Best", 12), tee("G3", "9:00 AM", 1, "Cy", "Cole", 12, { round: "Monday" })]);
  const plan = planWorkbook(parseWorkbook({ Settings: settings, Rounds: rounds, "Tee Sheet": sheet }), emptyCtx());
  assert.equal(plan.ok, false);
  assert.match(plan.errors[0].text, /Round "Monday" isn't in the Rounds sheet/);
  assert.deepEqual(plan.tee.map((t) => [t.roundLabel, t.groups.map((g) => g.name)]), [["Sunday", ["G1"]], ["Saturday", ["G2"]]]);

  // multiple rounds off: the column is ignored with a note
  const off = planWorkbook(parseWorkbook({ "Tee Sheet": withRows([tee("G1", "9:00 AM", 1, "Ann", "Able", 12, { round: "Sunday" })]) }), emptyCtx());
  assert.ok(off.ok);
  assert.equal(off.tee[0].roundLabel, "Round 1");
  assert.ok(off.problems.some((p) => /Round column was ignored/.test(p.text)));
});

test("an old one-sheet tee sheet file still works", () => {
  const ws = XLSX.utils.aoa_to_sheet([
    TEE_COLUMNS.slice(0, 7).map(([h]) => h),
    ["Group 1", "9:00 AM", 1, "Ann", "Able", 12, ""],
    ["Group 1", "", "", "Bob", "Best", 18, ""],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const parsed = parseWorkbook(sheetsFromWorkbook(XLSX, wb));
  assert.equal(parsed.tee.length, 2);
  assert.equal(parsed.settings.length, 0);
  assert.ok(planWorkbook(parsed, emptyCtx()).ok);
});

test("the template is built from the settings list and reads back as 'nothing to change'", async () => {
  const buffer = await buildWorkbookBuffer();
  const wb = XLSX.read(buffer, { type: "buffer" });
  assert.deepEqual(wb.SheetNames, [SHEET.settings, SHEET.rounds, SHEET.teeSheet, SHEET.guide]);

  const sheets = sheetsFromWorkbook(XLSX, wb);
  assert.deepEqual(Object.keys(sheets), [SHEET.settings, SHEET.rounds, SHEET.teeSheet]); // the guide is skipped
  assert.deepEqual(sheets[SHEET.settings].map((r) => r.key), workbookSettings().map((s) => s.key));
  assert.deepEqual(XLSX.utils.sheet_to_json(wb.Sheets[SHEET.teeSheet], { header: 1 })[0], TEE_COLUMNS.map(([h]) => h));
  assert.equal(sheets[SHEET.teeSheet].length, 0); // the blank rows hold no values, so nothing reads as a row
  assert.equal(sheets[SHEET.rounds].length, 0);

  const plan = planWorkbook(parseWorkbook(sheets), emptyCtx());
  assert.deepEqual(plan.problems, []);
  assert.equal(plan.nothingToDo, true);

  // yes/no, list and number settings have drop-downs and limits in place
  const x = new ExcelJS.Workbook();
  await x.xlsx.load(buffer);
  const sheet = x.getWorksheet(SHEET.settings);
  const rowOf = (key) => sheet.getRows(2, workbookSettings().length).find((r) => r.getCell(7).value === key);
  assert.equal(rowOf("multiRound").getCell(3).dataValidation.type, "list");
  assert.match(rowOf("handicapBasis").getCell(3).dataValidation.formulae[0], /Course Handicap,Field-Relative/);
  assert.deepEqual(rowOf("minDrinks").getCell(3).dataValidation.formulae, [0, 99]);
  assert.equal(x.getWorksheet(SHEET.teeSheet).getCell("H2").dataValidation.type, "textLength");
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

test("a filled-in workbook: settings, two rounds, groups with codes across both days", async () => {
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
  const ts = x.getWorksheet(SHEET.teeSheet);
  const put = (n, v) => v.forEach((val, i) => (ts.getCell(n, i + 1).value = val));
  put(2, ["Group 1", "9:00 AM", 1, "Ann", "Able", 12, "", "BIRDIE", "Saturday"]);
  put(3, ["Group 1", "", "", "Bob", "Best", 18, "", "", "Saturday"]);
  put(4, ["Group 1", "9:30 AM", 1, "Ann", "Able", 12, "", "EAGLE1", "Sunday"]);
  put(5, ["Group 1", "", "", "Bob", "Best", 18, "", "", "Sunday"]);

  const wb = XLSX.read(await x.xlsx.writeBuffer(), { type: "buffer" });
  const plan = planWorkbook(parseWorkbook(sheetsFromWorkbook(XLSX, wb)), emptyCtx());
  assert.deepEqual(plan.problems, []);
  assert.deepEqual(plan.settingChanges.map((c) => [c.key, c.to]), [
    ["eventName", "Spring Open"],
    ["handicapBasis", "field_relative"],
    ["multiRound", true],
    ["drinkingEnabled", true],
    ["drinkingVariant", "credit"],
    ["maxDrinks", 4],
  ]);
  assert.deepEqual(plan.roundsToAdd, ["Saturday", "Sunday"]);
  assert.equal(plan.activeRoundLabel, "Saturday");
  // the active round (Saturday) is applied last, so players' team labels end up matching it
  assert.deepEqual(plan.tee.map((t) => [t.roundLabel, t.groups[0].code]), [["Sunday", "EAGLE1"], ["Saturday", "BIRDIE"]]);
  assert.deepEqual(plan.settingChanges.slice(0, 3).map((c) => [c.fromText, c.toText]), [["The Pairing Event", "Spring Open"], ["Course Handicap", "Field-Relative"], ["No", "Yes"]]);
  assert.equal(plan.counts.newPlayers, 2); // the same two people play both days
  assert.equal(plan.counts.groups, 2);
});

test("a two-day workbook uploaded again changes nothing, even though players are in different groups each day", () => {
  // after the first upload: Saturday is active, so each player's team label is their Saturday group
  const ctx = emptyCtx({
    appSettings: { event_name: "X", handicap_basis: "course", multi_game_enabled: false, multi_round_enabled: true, tagline: null, logo_data: null, drinking: null },
    rounds: [{ id: "r1", label: "Saturday", is_active: true }, { id: "r2", label: "Sunday", is_active: false }],
    players: [
      { id: "pa", name: "Ann Able", handicap: 12, charity: null, team_label: "Group 1" },
      { id: "pb", name: "Bob Best", handicap: 18, charity: null, team_label: "Group 1" },
    ],
    foursomes: [
      { id: "f1", group_name: "Group 1", code: "AAAAAA", round_id: "r1" },
      { id: "f2", group_name: "Group 2", code: "BBBBBB", round_id: "r2" },
    ],
    foursomePlayers: [{ foursome_id: "f1", player_id: "pa" }, { foursome_id: "f1", player_id: "pb" }, { foursome_id: "f2", player_id: "pa" }, { foursome_id: "f2", player_id: "pb" }],
  });
  const sheet = withRows([
    tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12, { round: "Saturday" }),
    tee("Group 1", "", "", "Bob", "Best", 18, { round: "Saturday" }),
    tee("Group 2", "10:00 AM", 1, "Ann", "Able", 12, { round: "Sunday" }),
    tee("Group 2", "", "", "Bob", "Best", 18, { round: "Sunday" }),
  ]);
  const plan = planWorkbook(parseWorkbook({ "Tee Sheet": sheet }), ctx);
  assert.deepEqual(plan.problems, []);
  assert.deepEqual(plan.tee.map((t) => t.roundLabel), ["Sunday", "Saturday"]);
  assert.equal(plan.counts.updatedPlayers, 0);
  assert.equal(plan.nothingToDo, true);
});

test("handicaps: blank is 0, whole numbers 0 to 54 are fine, anything else is an error", () => {
  assert.deepEqual(readHandicap(""), { value: 0 });
  assert.deepEqual(readHandicap(undefined), { value: 0 });
  assert.deepEqual(readHandicap("12"), { value: 12 });
  assert.deepEqual(readHandicap(54), { value: 54 });
  assert.deepEqual(readHandicap(0), { value: 0 });
  for (const bad of ["abc", 55, 180, -1, 2.5, "1e3"]) assert.ok(readHandicap(bad).error, String(bad));
  assert.match(readHandicap("+2").error, /plus handicap/);

  const plan = planWorkbook(parseWorkbook({ "Tee Sheet": withRows([tee("G1", "9:00 AM", 1, "Ann", "Able", "+2"), tee("G1", "", "", "Bob", "Best", 180), tee("G1", "", "", "Cy", "Cole", "")]) }), emptyCtx());
  assert.equal(plan.ok, false);
  assert.equal(plan.errors.length, 2);
  assert.match(plan.errors[0].text, /Ann Able: handicap .{4} looks like a plus handicap/);
  assert.match(plan.errors[1].text, /Bob Best: handicap "180" isn't a whole number from 0 to 54/);
});

test("a player with different details in different rounds is compared with how they end up (the active round is last)", () => {
  const ctx = emptyCtx({
    appSettings: { event_name: "X", handicap_basis: "course", multi_game_enabled: false, multi_round_enabled: true, tagline: null, logo_data: null, drinking: null },
    rounds: [{ id: "r1", label: "Saturday", is_active: true }, { id: "r2", label: "Sunday", is_active: false }],
    // after the first upload: Saturday's row was applied last, so Saturday's charity and group are what is saved
    players: [{ id: "pa", name: "Ann Able", handicap: 12, charity: "Food Bank", team_label: "Group 1" }],
    foursomes: [{ id: "f1", group_name: "Group 1", code: "AAAAAA", round_id: "r1" }, { id: "f2", group_name: "Group 9", code: "BBBBBB", round_id: "r2" }],
    foursomePlayers: [{ foursome_id: "f1", player_id: "pa" }, { foursome_id: "f2", player_id: "pa" }],
  });
  const sheet = withRows([
    tee("Group 1", "9:00 AM", 1, "Ann", "Able", 12, { round: "Saturday", charity: "Food Bank" }),
    tee("Group 9", "10:00 AM", 1, "Ann", "Able", 12, { round: "Sunday", charity: "" }),
  ]);
  const plan = planWorkbook(parseWorkbook({ "Tee Sheet": sheet }), ctx);
  assert.equal(plan.counts.updatedPlayers, 0);
  assert.equal(plan.nothingToDo, true);
});

test("which sheet of an uploaded file is the Tee Sheet", () => {
  assert.equal(teeSheetName(["Settings", "Rounds", "Tee Sheet", "How to fill this in"]), "Tee Sheet");
  assert.equal(teeSheetName(["Rounds", "tee sheet"]), "tee sheet");
  assert.equal(teeSheetName(["Sheet1"]), "Sheet1"); // an old one-sheet file, whatever it is called
  assert.equal(teeSheetName(["Players", "How to fill this in"]), "Players");
  assert.equal(teeSheetName(["Settings", "Rounds", "How to fill this in"]), null); // no tee sheet in it
});
