// Reads an .xlsx file into the plain rows that lib/workbook.js understands: { sheetName: [{ tidied_heading: value, _row }] }.

import { normKey } from "../../lib/teeSheet.js";
import { SHEET } from "../../lib/workbook.js";

/** From an already-read SheetJS workbook (the guide sheet is skipped; it is only for people). */
export function sheetsFromWorkbook(XLSX, wb) {
  const sheets = {};
  for (const name of wb.SheetNames) {
    if (name.trim().toLowerCase() === SHEET.guide.toLowerCase()) continue;
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: "" });
    sheets[name] = raw.map((r, i) => {
      const out = { _row: i + 2 };
      for (const [k, v] of Object.entries(r)) out[normKey(k)] = v;
      return out;
    });
  }
  return sheets;
}

/** Reads an uploaded file. The Excel library is loaded only now, so nobody downloads it just to open the app. */
export async function readWorkbookFile(file) {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return sheetsFromWorkbook(XLSX, wb);
}
