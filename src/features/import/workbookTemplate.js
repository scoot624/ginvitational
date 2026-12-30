// Builds the blank tournament workbook (the template people download). It is made fresh from the settings list every time,
// so a setting added to src/lib/settingsRegistry.js shows up in the template without anyone editing a file.

import { workbookSettings } from "../../lib/settingsRegistry.js";
import { ROUNDS_COLUMNS, SETTINGS_COLUMNS, SHEET, TEE_COLUMNS, allowedText, defaultText } from "../../lib/workbook.js";
import { COUNTING_NAMES, GAMES_COLUMNS, GAME_TYPE_NAMES, MATCH_HANDICAP_NAMES } from "../../lib/workbookGames.js";

const FONT = { name: "Arial", size: 10 };
const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9E4D4" } };
const FILL_IN = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF8DC" } };
const THIN = { style: "thin", color: { argb: "FFBFBFBF" } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function styleHeader(row) {
  row.eachCell((c) => {
    c.font = { ...FONT, bold: true };
    c.fill = HEADER_FILL;
    c.border = BORDER;
    c.alignment = { vertical: "middle", wrapText: true };
  });
  row.height = 22;
}

const TEE_ROWS = 200; // blank rows with their checks already in place

/** The blank workbook as bytes (an .xlsx file). */
export async function buildWorkbookBuffer() {
  const mod = await import("exceljs");
  const ExcelJS = mod.default || mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = "The Ginvitational";

  // ---------------- Players ----------------
  const wt = wb.addWorksheet(SHEET.players, { views: [{ state: "frozen", ySplit: 1 }] });
  wt.columns = [16, 12, 14, 16, 18, 10, 24, 10, 16, 12].map((width) => ({ width }));
  styleHeader(wt.addRow(TEE_COLUMNS.map(([heading]) => heading)));
  for (let i = 0; i < TEE_ROWS; i++) {
    const r = wt.addRow(TEE_COLUMNS.map(() => null));
    r.eachCell({ includeEmpty: true }, (c) => {
      c.font = FONT;
      c.border = BORDER;
    });
    r.getCell(2).numFmt = "h:mm AM/PM";
    r.getCell(3).dataValidation = { type: "whole", operator: "between", allowBlank: true, formulae: [1, 18], showErrorMessage: true, errorTitle: "Starting Hole", error: "A whole number from 1 to 18." };
    r.getCell(6).dataValidation = { type: "whole", operator: "between", allowBlank: true, formulae: [0, 54], showErrorMessage: true, errorTitle: "Handicap", error: "A whole number from 0 to 54." };
    r.getCell(8).dataValidation = { type: "textLength", operator: "equal", allowBlank: true, formulae: [6], showErrorMessage: true, errorTitle: "Code", error: "Exactly 6 letters or numbers, or leave blank for a random code." };
  }

  // ---------------- Settings ----------------
  const ws = wb.addWorksheet(SHEET.settings, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [24, 40, 24, 22, 40, 70, 18].map((width) => ({ width }));
  styleHeader(ws.addRow(SETTINGS_COLUMNS));
  workbookSettings().forEach((s, i) => {
    const r = ws.addRow([s.section, s.label, null, defaultText(s), allowedText(s), s.note + (s.storage.kind === "browser" ? " Saved on the device that does the upload." : ""), s.key]);
    r.eachCell((c, col) => {
      c.font = col === 7 ? { ...FONT, color: { argb: "FF888888" }, size: 8 } : FONT;
      c.border = BORDER;
      c.alignment = { vertical: "top", wrapText: true };
    });
    const value = r.getCell(3);
    value.fill = FILL_IN;
    if (s.type === "yesno") value.dataValidation = { type: "list", allowBlank: true, formulae: ['"Yes,No"'] };
    else if (s.type === "list") value.dataValidation = { type: "list", allowBlank: true, formulae: [`"${s.allowed.map((c) => c.label).join(",")}"`] };
    else if (s.type === "number") {
      value.dataValidation = {
        type: "whole",
        operator: "between",
        allowBlank: true,
        formulae: [s.allowed.min, s.allowed.max],
        showErrorMessage: true,
        errorTitle: s.label,
        error: allowedText(s),
      };
    }
    void i;
  });

  // ---------------- Rounds ----------------
  const wr = wb.addWorksheet(SHEET.rounds, { views: [{ state: "frozen", ySplit: 1 }] });
  wr.columns = [34, 12].map((width) => ({ width }));
  styleHeader(wr.addRow(ROUNDS_COLUMNS));
  for (let i = 0; i < 10; i++) {
    const r = wr.addRow([null, null]);
    r.eachCell({ includeEmpty: true }, (c) => {
      c.font = FONT;
      c.border = BORDER;
      c.fill = FILL_IN;
    });
    r.getCell(2).dataValidation = { type: "list", allowBlank: true, formulae: ['"Yes,No"'] };
  }

  // ---------------- Games ----------------
  const wgm = wb.addWorksheet(SHEET.games, { views: [{ state: "frozen", ySplit: 1 }] });
  wgm.columns = [26, 22, 12, 18, 14, 10, 54, 12, 12, 24, 14, 14].map((width) => ({ width }));
  styleHeader(wgm.addRow(GAMES_COLUMNS.map(([heading]) => heading)));
  const list = (names) => ({ type: "list", allowBlank: true, formulae: [`"${names.join(",")}"`] });
  for (let i = 0; i < 10; i++) {
    const r = wgm.addRow(GAMES_COLUMNS.map(() => null));
    r.eachCell({ includeEmpty: true }, (c) => {
      c.font = FONT;
      c.border = BORDER;
      c.fill = FILL_IN;
      c.alignment = { vertical: "top", wrapText: true };
    });
    r.getCell(2).dataValidation = list(GAME_TYPE_NAMES);
    r.getCell(4).dataValidation = list(COUNTING_NAMES);
    r.getCell(6).dataValidation = list(["2", "4"]);
    r.getCell(10).dataValidation = list(MATCH_HANDICAP_NAMES);
  }

  // ---------------- Guide ----------------
  const wg = wb.addWorksheet(SHEET.guide);
  wg.columns = [24, 14, 90, 24].map((width) => ({ width }));
  const line = (cells, opts = {}) => {
    const r = wg.addRow(cells);
    r.eachCell({ includeEmpty: false }, (c) => {
      c.font = { ...FONT, bold: !!opts.bold, size: opts.size || FONT.size };
      c.alignment = { vertical: "top", wrapText: true };
      if (opts.header) {
        c.fill = HEADER_FILL;
        c.border = BORDER;
      }
    });
    return r;
  };
  line(["How to fill in the tournament workbook"], { bold: true, size: 14 });
  line(["Fill in the sheets you need, then upload it in Admin → Import Players & Settings. You'll see a preview first, with any errors (which block the import) and warnings (which don't), and nothing is saved until you press Import. This sheet is only a guide: the app ignores it. You can leave any sheet or row blank."]);
  line([""]);
  line(["Settings sheet"], { bold: true, size: 12 });
  line(["Type your choice in the yellow Value column. A blank Value means \"leave this setting as it is\". The Default and Allowed values columns show what each setting can be. Don't change the Key column."]);
  line([""]);
  line(["Rounds sheet"], { bold: true, size: 12 });
  line(["Only used when \"Enable multiple rounds for this event\" is Yes. List each round once, in order. Mark one as Active (the round scores are being entered for). Rounds that already exist are left alone; nothing is ever deleted."]);
  line([""]);
  line(["Games sheet"], { bold: true, size: 12 });
  line(["One row per game. Leave the whole sheet empty to set up no games. A game with the same name as one that's already in the event is left exactly as it is (nothing is ever changed or deleted). Team games (Better Ball, Scramble, Alternate Shot, Multi-Format Round) get their teams from the foursomes on the Players sheet, the same way Add Game does. A blank cell uses the usual choice."]);
  line(["Column", "Used by", "What to enter", "Example"], { bold: true, header: true });
  [
    ["Game", "All", "The game's name. Blank uses the type's name.", "Saturday Better Ball"],
    ["Type", "All", "Choose from the list: Individual Net, Individual Gross, 2-Man Better Ball, 4-Man Better Ball, 2-Man Scramble, 4-Man Scramble, 2-Man Alternate Shot, Multi-Format Round, Match Play or Ryder Cup.", "Ryder Cup"],
    ["Handicap %", "Better Ball, Match Play, Ryder Cup", "The share of handicap used, a whole number from 1 to 200. Blank: 90 for 2-Man Better Ball, 80 for 4-Man Better Ball, 100 for the match games.", "90"],
    ["Counting", "Better Ball", "How many scores count: Best Net, 1 Net + 1 Gross (2-Man) or 2 Net, 2 Gross + 1 Net (4-Man). Blank is Best Net.", "Best Net"],
    ["Scramble %", "Scramble, Alternate Shot", "The handicap percentage for each player, lowest handicap first, like 35/15 for a pair or 40/30/20/10 for four. Blank uses those usual numbers.", "35/15"],
    ["Team size", "Multi-Format Round", "2 or 4.", "2"],
    ["Segments", "Multi-Format Round", "Which holes play which format, separated by semicolons: Scramble, Better Ball, Total Score or Alternate Shot (pairs only). A Scramble can end with its percentages (1-6 Scramble 35/15) and any other segment with its handicap (7-12 Better Ball 90%).", "1-6 Scramble; 7-12 Better Ball; 13-18 Total Score"],
    ["Side A / Side B", "Ryder Cup", "The two sides' names. Blank is USA and Europe. A side can be renamed later in Admin.", "USA"],
    ["Match handicap", "Match Play, Ryder Cup", "Strokes off the lowest, Full handicap (net) or Gross (no handicap). Blank is Strokes off the lowest.", "Strokes off the lowest"],
    ["Points for a win / half", "Match Play, Ryder Cup", "Points a win and a half are worth. Blank is 1 and 0.5.", "1"],
  ].forEach((c) => line(c));
  line(["Ryder Cup: put each player's side in the Side column of the Players sheet. The matches themselves aren't in the workbook: once it is uploaded, make each day's matches in Admin → Games → Manage matches (\"Make matches from this day's foursomes\" pairs each foursome, two from each side, and you can change any pairing)."]);
  line([""]);
  line(["Players sheet"], { bold: true, size: 12 });
  line(["Column", "Required?", "What to enter", "Example"], { bold: true, header: true });
  const cols = [
    ["Foursome", "Yes", "The foursome's name. Players with the same Foursome play together (usually 4 players). This also becomes the player's team for 2-Man / 4-Man games. (An older sheet that calls this column Team still works.)", "Group 1"],
    ["Tee Time", "Yes", "The group's tee time, like 9:00 AM. Only the first player listed in each group is read for this.", "9:00 AM"],
    ["Starting Hole", "Yes", "The hole the group starts on, 1 to 18 (use 1 for a regular start, or spread groups across holes for a shotgun). Only the first player listed in each group is read. Blank or out of range becomes 1.", "1"],
    ["First Name", "Yes", "Player's first name.", "Ann"],
    ["Last Name", "Yes", "Player's last name.", "Able"],
    ["Handicap", "No", "A whole number, usually 0 to 54. Blank counts as 0. Type a plus handicap as a negative number, like -2.", "12"],
    ["Charity", "No", "Optional text.", "Local Food Bank"],
    ["Code", "No", "The group's own access code, exactly 6 letters or numbers (capitals are fine either way). Leave it blank and the app makes a random one. Only the first player listed in each group is read. No two groups can share a code.", "BIRDIE"],
    ["Round", "No", "Which round this row is for, spelled the same as on the Rounds sheet. Blank means the active round. Ignored when multiple rounds is off.", "Saturday"],
    ["Side", "No", "Only for a Ryder Cup on the Games sheet: which side this player is on, spelled the same as Side A or Side B there (USA or Europe unless you renamed them). A player has one side for the whole event.", "USA"],
  ];
  cols.forEach((c) => line(c));
  line([""]);
  line(["Good to know"], { bold: true, size: 12 });
  [
    "• Keep the headings in row 1 of each sheet as they are. Capital letters don't matter, but the names do. Extra columns are ignored.",
    "• Every filled-in row on the Players sheet is read, so delete any practice rows before you upload. Columns the app doesn't use yet (like Team and Tee) are ignored.",
    "• A player is matched by full name. Uploading again updates their handicap, charity and team instead of adding them twice, and moves them if their group changed.",
    "• A row with no Foursome is added as a player but isn't put in a foursome.",
    "• The Side column is only read when the Games sheet has a new Ryder Cup. A player with no Side isn't on either side (they can be added later in Admin).",
    "• An upload never deletes players. The Replace box on the upload screen (ticked by default) clears the round's foursomes first and rebuilds them from this file; untick it to only add and update.",
    "• Uploading the same workbook twice is safe: the second time there is nothing new to change.",
  ].forEach((t) => line([t]));
  line([""]);
  line(["Example (this is how a filled-in Players sheet looks; don't copy it in unless you want these players)"], { bold: true });
  line(TEE_COLUMNS.map(([h]) => h).slice(0, 8), { bold: true, header: true });
  [
    ["Group 1", "9:00 AM", 1, "Ann", "Able", 12, "Local Food Bank", "BIRDIE"],
    ["Group 1", "", "", "Bob", "Best", 18, "", ""],
    ["Group 2", "9:12 AM", 1, "Eli", "Ellis", 9, "", ""],
    ["Group 2", "", "", "Fay", "Fox", 15, "", ""],
  ].forEach((r) => line(r));

  return wb.xlsx.writeBuffer();
}

/** Builds the template and hands it to the browser as a download. */
export async function downloadWorkbookTemplate() {
  const buffer = await buildWorkbookBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "Ginvitational_Tournament_Workbook.xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
