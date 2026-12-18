// Builds the blank tournament workbook (the template people download). It is made fresh from the settings list every time,
// so a setting added to src/lib/settingsRegistry.js shows up in the template without anyone editing a file.

import { workbookSettings } from "../../lib/settingsRegistry.js";
import { ROUNDS_COLUMNS, SETTINGS_COLUMNS, SHEET, TEE_COLUMNS, allowedText, defaultText } from "../../lib/workbook.js";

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
  wt.columns = [16, 12, 14, 16, 18, 10, 24, 10, 16].map((width) => ({ width }));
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
  ];
  cols.forEach((c) => line(c));
  line([""]);
  line(["Good to know"], { bold: true, size: 12 });
  [
    "• Keep the headings in row 1 of each sheet as they are. Capital letters don't matter, but the names do. Extra columns are ignored.",
    "• Every filled-in row on the Players sheet is read, so delete any practice rows before you upload. Columns the app doesn't use yet (like Team and Tee) are ignored.",
    "• A player is matched by full name. Uploading again updates their handicap, charity and team instead of adding them twice, and moves them if their group changed.",
    "• A row with no Foursome is added as a player but isn't put in a foursome.",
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
