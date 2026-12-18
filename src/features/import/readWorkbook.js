// Reads an .xlsx file into the plain rows that lib/workbook.js understands: { sheetName: [{ tidied_heading: value, _row }] }.

import { normKey } from "../../lib/teeSheet.js";
import { SHEET } from "../../lib/workbook.js";

/** From an already-read SheetJS workbook (the guide sheet is skipped; it is only for people). */
export function sheetsFromWorkbook(XLSX, wb) {
  const sheets = {};
  for (const name of wb.SheetNames) {
    // the guide is for people, and Games / Course / Instructions / Lists are parts of the workbook that aren't read yet
    if ([SHEET.guide, "Games", "Course", "Instructions", "Lists"].some((n) => n.toLowerCase() === name.trim().toLowerCase())) continue;
    const ws = wb.Sheets[name];
    const raw = XLSX.utils.sheet_to_json(ws, { defval: "" });
    const rows = raw.map((r, i) => {
      const out = { _row: i + 2 };
      for (const [k, v] of Object.entries(r)) out[normKey(k)] = v;
      return out;
    });
    // the column headings, even when the sheet has no rows under them
    rows.headers = (XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" })[0] || []).map((h) => normKey(h)).filter(Boolean);
    sheets[name] = rows;
  }
  return sheets;
}

/** Reads an uploaded file. The Excel library is loaded only now, so nobody downloads it just to open the app. */
export async function readWorkbookFile(file) {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return sheetsFromWorkbook(XLSX, wb);
}
