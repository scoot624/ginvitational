// The setup workbook: what its sheets and columns are, how a filled-in one is read and checked, and the plan of what
// uploading it would change (shown as a preview before anything is saved). Pure functions, no React and no network.
// Tested in tests/workbook.test.mjs. The Excel file itself is read/written elsewhere (features/import).

import { normalizeDrinking } from "./drinks.js";
import { clampInt } from "./golf.js";
import { listLabel, readBrowserSetting, settingFor, workbookSettings } from "./settingsRegistry.js";
import { excelTimeToDbTime, fullNameFromRow } from "./teeSheet.js";
import { teamPool } from "./teamBuilder.js";
import { GAMES_SHEET, parseGameRows, planGames } from "./workbookGames.js";
import { CODE_LENGTH, cleanCode } from "./util.js";

export const SHEET = { players: "Players", settings: "Settings", rounds: "Rounds", games: GAMES_SHEET, teeSheet: "Tee Sheet", guide: "How to fill this in" };

// Sheets that aren't the players sheet. Course, Instructions and Lists belong to later parts of the workbook and are ignored.
const OTHER_SHEETS = [SHEET.settings, SHEET.rounds, SHEET.games, SHEET.guide, "Course", "Instructions", "Lists"];

/** [heading, key] for every column of the Players sheet. Code, Round and Side are optional. */
export const TEE_COLUMNS = [
  ["Foursome", "foursome"],
  ["Tee Time", "tee_time"],
  ["Starting Hole", "starting_hole"],
  ["First Name", "first_name"],
  ["Last Name", "last_name"],
  ["Handicap", "handicap"],
  ["Charity", "charity"],
  ["Code", "code"],
  ["Round", "round"],
  ["Side", "side"],
];
export const SETTINGS_COLUMNS = ["Section", "Setting", "Value", "Default", "Allowed values", "Notes", "Key"];
export const ROUNDS_COLUMNS = ["Round", "Active"];

// The columns the app reads. "team" is the foursome in an old one-sheet file; next to a Foursome column it's the game team,
// which (like "tee") the app doesn't use yet.
const USED_COLUMNS = ["foursome", "team", "tee_time", "starting_hole", "first_name", "last_name", "handicap", "charity", "code", "round", "side"];
const NOT_USED_YET = { team: "Team", tee: "Tee" };

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const normLoose = (s) => norm(s).replace(/[_-]/g, " ");
const isBlank = (v) => v === undefined || v === null || String(v).trim() === "";

// ------------------------------------------------------------------------------------------------------------------
// Dates (Excel keeps a date as a number of days)

/** An Excel date number (days since 1899-12-30) as "2026-07-04", or null if it isn't one. */
export function excelSerialToIso(n) {
  if (!Number.isFinite(n) || n < 20000 || n > 80000) return null;
  return new Date(Math.round((n - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
}

/** A date from whatever was typed or stored: an Excel number, a real date, "2026-07-04" or "7/4/2026". "2026-07-04" or null. */
export function readDateValue(raw) {
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, "0")}-${String(raw.getDate()).padStart(2, "0")}` : null;
  if (typeof raw === "number") return excelSerialToIso(raw);
  const t = String(raw ?? "").trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  if (/^\d+(\.\d+)?$/.test(t)) return excelSerialToIso(Number(t));
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return null;
}

/** "2026-07-04" as "July 4, 2026". */
export function dateText(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

// ------------------------------------------------------------------------------------------------------------------
// Settings: what is allowed, and reading a typed value

/** How a setting's allowed values read in the template ("Yes or No", "A whole number from 0 to 99", ...). */
export function allowedText(s) {
  if (s.type === "yesno") return "Yes or No";
  if (s.type === "number") return `A whole number from ${s.allowed.min} to ${s.allowed.max}`;
  if (s.type === "list") return s.allowed.map((c) => c.label).join(", or ");
  if (s.type === "date") return "A date, like 2026-07-04";
  return s.storage.nullMeansDefault ? `Any text. Type (none) for no ${s.label.toLowerCase()}.` : "Any text";
}

/** How a setting's default reads in the template. */
export function defaultText(s) {
  if (s.type === "yesno") return s.default ? "Yes" : "No";
  if (s.type === "list") return s.allowed.find((c) => c.value === s.default)?.label ?? String(s.default);
  return String(s.default ?? "");
}

// "Show / Hide" and "Enabled / Disabled" are just other ways of saying yes and no
const YES = new Set(["yes", "y", "true", "on", "1", "show", "enabled", "enable"]);
const NO = new Set(["no", "n", "false", "off", "0", "hide", "disabled", "disable"]);

/** Reads what was typed for a setting. { skip } for blank, { value } when fine, { error } in plain words. */
export function coerceSetting(s, raw) {
  if (isBlank(raw)) return { skip: true };
  if (s.type === "yesno") {
    const t = typeof raw === "boolean" ? (raw ? "yes" : "no") : norm(raw);
    if (YES.has(t)) return { value: true };
    if (NO.has(t)) return { value: false };
    return { error: `"${raw}" isn't one of Yes, No, Show or Hide.` };
  }
  if (s.type === "number") {
    const n = Number(String(raw).trim());
    const { min, max } = s.allowed;
    if (!Number.isInteger(n) || n < min || n > max) return { error: `"${raw}" isn't a whole number from ${min} to ${max}.` };
    return { value: n };
  }
  if (s.type === "list") {
    const t = normLoose(raw);
    const c = s.allowed.find((x) => normLoose(x.value) === t || normLoose(x.label) === t);
    return c ? { value: c.value } : { error: `"${raw}" isn't one of: ${s.allowed.map((x) => x.label).join(", ")}.` };
  }
  if (s.type === "date") {
    const iso = readDateValue(raw);
    return iso ? { value: iso } : { error: `"${raw}" isn't a date.` };
  }
  const t = String(raw).trim();
  if (s.storage.nullMeansDefault && norm(t) === "(none)") return { value: "" };
  return { value: t };
}

/** A value as people read it: Yes/No, a list choice's label, a date, "(none)" for blank text. */
export function settingValueText(s, v) {
  if (s.type === "yesno") return v ? "Yes" : "No";
  if (s.type === "list") return listLabel(s.key, v);
  if (s.type === "date" && v) return dateText(v);
  return v === "" ? "(none)" : String(v);
}

/** The value in effect now for a setting, given the saved app_settings row (or, for a per-device setting, this device). */
export function currentSettingValue(s, appSettings) {
  if (s.storage.kind === "browser") return readBrowserSetting(s.key);
  const row = appSettings || {};
  if (s.storage.kind === "json") return normalizeDrinking(row[s.storage.column])[s.storage.field];
  const v = row[s.storage.column];
  if (v === undefined || v === null) return s.default;
  if (s.type === "text" && v === "" && !s.storage.nullMeansDefault) return s.default;
  return v;
}

/** The app_settings columns to write for a list of changes ({ key, to }); per-device settings aren't part of it. */
export function buildSettingsUpdate(changes, appSettings) {
  const update = {};
  for (const ch of changes) {
    const s = settingFor(ch.key);
    if (s.storage.kind === "browser") continue;
    if (s.storage.kind === "column") update[s.storage.column] = ch.to;
    else update[s.storage.column] = { ...(update[s.storage.column] ?? (appSettings || {})[s.storage.column] ?? {}), [s.storage.field]: ch.to };
  }
  if (update.drinking) update.drinking = normalizeDrinking(update.drinking);
  return update;
}

// ------------------------------------------------------------------------------------------------------------------
// Reading a filled-in workbook

/**
 * A row's handicap as it will be saved. { value } when fine; { value, warn } when it will be saved but looks wrong
 * (not a number, not whole, or outside -10 to 54); { error } for a typed "+2" (a plus handicap is typed as -2).
 */
export function readHandicap(raw) {
  if (isBlank(raw)) return { value: 0 };
  const t = String(raw).trim();
  if (t.startsWith("+")) return { error: `"${t}" looks like a plus handicap. Type a plus handicap as a negative number, like -2.` };
  const n = Number(t);
  if (!Number.isFinite(n)) return { value: 0, warn: `"${t}" isn't a number, so it becomes 0.` };
  const value = Math.trunc(n);
  if (value !== n) return { value, warn: `"${t}" isn't a whole number, so it becomes ${value}.` };
  if (value < -10 || value > 54) return { value, warn: `${value} is outside the usual range of -10 to 54. Is that right?` };
  return { value };
}

/**
 * Which sheet of an uploaded file holds the players: the one named Players; otherwise the one named Tee Sheet (the first
 * template's name); otherwise the first sheet that isn't one of the workbook's other sheets (so an old one-sheet file,
 * whatever its sheet is called, still works). null if there isn't one.
 */
export function playersSheetName(names) {
  for (const want of [SHEET.players, SHEET.teeSheet]) {
    const exact = names.find((n) => norm(n) === norm(want));
    if (exact) return exact;
  }
  const others = OTHER_SHEETS.map(norm);
  return names.find((n) => !others.includes(norm(n))) ?? null;
}
export const teeSheetName = playersSheetName;

const findSheet = (sheets, name) => {
  const k = Object.keys(sheets).find((n) => norm(n) === norm(name));
  return k ? sheets[k] : null;
};

// a row that looks like it holds a PIN or password: never read, never used
const looksSecret = (label) => /\b(pin|passcode|password|passphrase|secret|token|api key|admin code|access code)\b/i.test(String(label ?? ""));

const settingNames = (s) => [s.key, s.label, ...(s.aliases || [])].map(norm);

/**
 * `sheets` = { sheetName: [row objects keyed by tidied headings (first_name, tee_time, ...), each with _row = its Excel row] };
 * a rows array may carry `.headers` (the sheet's tidied column headings), which is how a sheet with no rows still shows its columns.
 * Returns what was found, plus problems: { level: "error" | "warn", sheet, row, text }.
 */
export function parseWorkbook(sheets) {
  const problems = [];
  const problem = (level, sheet, row, text) => problems.push({ level, sheet, row, text });

  // ---- Settings ----
  const settings = [];
  const known = workbookSettings();
  const byName = new Map();
  for (const s of known) for (const n of settingNames(s)) if (!byName.has(n)) byName.set(n, s);
  const settingRows = findSheet(sheets, SHEET.settings);
  const seen = new Set();
  for (const r of settingRows || []) {
    const label = String(r.setting ?? "").trim();
    const key = String(r.key ?? "").trim();
    if (!label && !key) continue;
    const typed = r.value;
    const blank = isBlank(typed);
    if (looksSecret(label) || looksSecret(key)) {
      if (!blank) problem("warn", SHEET.settings, r._row, `"${label || key}" looks like a PIN or password, so it was skipped. Passwords are never read from a file.`);
      continue;
    }
    const s = byName.get(norm(key)) || byName.get(norm(label));
    if (!s) {
      if (!blank) {
        const iso = /date/i.test(label) ? readDateValue(typed) : null;
        problem("warn", SHEET.settings, r._row, `Not available yet: ${label || key}${iso ? ` (${dateText(iso)})` : ""} (ignored).`);
      }
      continue;
    }
    if (seen.has(s.key)) {
      if (!blank) problem("warn", SHEET.settings, r._row, `"${s.label}" is listed more than once; the first value is used.`);
      continue;
    }
    seen.add(s.key);
    const c = coerceSetting(s, typed);
    if (c.skip) continue;
    if (c.error) {
      problem("error", SHEET.settings, r._row, `${s.label}: ${c.error}`);
      continue;
    }
    settings.push({ key: s.key, label: s.label, value: c.value, row: r._row });
  }

  // ---- Rounds ----
  const rounds = [];
  const roundSeen = new Set();
  for (const r of findSheet(sheets, SHEET.rounds) || []) {
    const label = String(r.round ?? "").trim();
    if (!label) continue;
    if (roundSeen.has(norm(label))) {
      problem("warn", SHEET.rounds, r._row, `Round "${label}" is listed more than once; the first one is used.`);
      continue;
    }
    roundSeen.add(norm(label));
    const t = norm(r.active);
    if (t && !YES.has(t) && !NO.has(t)) problem("error", SHEET.rounds, r._row, `Active for "${label}": "${r.active}" isn't Yes or No.`);
    rounds.push({ label, active: YES.has(t), row: r._row });
  }
  if (rounds.filter((r) => r.active).length > 1) problem("error", SHEET.rounds, null, "More than one round is marked Active. Only one can be.");

  // ---- Games ----
  const gameRows = findSheet(sheets, SHEET.games);
  const gamesParsed = parseGameRows(gameRows || []);
  problems.push(...gamesParsed.problems);

  // ---- Players (a one-sheet file like the old template is read from its first sheet) ----
  const playersName = playersSheetName(Object.keys(sheets));
  const playerRows = playersName ? sheets[playersName] : [];
  const tee = [];
  if (!playersName && !settingRows && !(gameRows && gameRows.length > 0)) problem("error", null, null, "That file has no Players sheet, Settings sheet or Games sheet, so there is nothing to import.");
  if (playersName && playerRows.length > 0) {
    const headers = playerRows.headers || [...new Set(playerRows.flatMap((r) => Object.keys(r)))].filter((k) => k !== "_row");
    const has = (k) => headers.includes(k);
    const groupCol = has("foursome") ? "foursome" : "team";
    // required columns
    const wanted = [[groupCol === "foursome" || !has("team") ? "foursome" : "team", "Foursome"], ["tee_time", "Tee Time"], ["starting_hole", "Starting Hole"], ["first_name", "First Name"], ["last_name", "Last Name"]];
    const missing = wanted.filter(([k]) => !has(k)).map(([, label]) => label);
    if (missing.length > 0) {
      problem("error", playersName, null, `The ${playersName} sheet is missing the column${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}.`);
    } else {
      // columns the app doesn't use
      const used = (k) => playerRows.some((r) => !isBlank(r[k]));
      for (const [k, label] of Object.entries(NOT_USED_YET)) {
        if (has(k) && !(k === "team" && groupCol === "team") && used(k)) problem("warn", playersName, null, `The ${label} column isn't used yet (ignored).`);
      }
      for (const k of headers) {
        if (k && !USED_COLUMNS.includes(k) && !NOT_USED_YET[k]) problem("warn", playersName, null, `The "${k}" column isn't used (ignored).`);
      }
      for (const r of playerRows) {
        const first = String(r.first_name ?? "").trim();
        const last = String(r.last_name ?? "").trim();
        const empty = Object.entries(r).every(([k, v]) => k === "_row" || isBlank(v));
        if (empty) continue;
        if (!first || !last) {
          const what = !first && !last ? "First name and last name are" : !first ? "First name is" : "Last name is";
          problem("error", playersName, r._row, `${what} missing.`);
          continue;
        }
        // the importer calls the foursome column "team"
        tee.push({ ...r, team: r[groupCol] });
      }
    }
  }

  return { settings, rounds, tee, games: gamesParsed.specs, problems, playersSheet: playersName };
}

// ------------------------------------------------------------------------------------------------------------------
// What uploading it would do

/**
 * `ctx` = the event as it is now: { appSettings, rounds, foursomes, players, foursomePlayers }, plus optionally
 * `replace` (the chosen round's existing foursomes are cleared first, like the Replace checkbox) and `defaultRoundLabel`
 * (the round for rows with no Round value; the active round if not given).
 * Returns a plan that can be shown as a preview and then applied: setting changes, rounds to add, and for each round
 * the foursomes (with codes) and players. `problems` with level "error" mean it must not be applied.
 */
export function planWorkbook(parsed, ctx) {
  const problems = [...parsed.problems];
  const problem = (level, sheet, row, text) => problems.push({ level, sheet, row, text });
  const appSettings = ctx.appSettings || {};
  const replacing = !!ctx.replace;
  const P = SHEET.players;

  // ---- settings ----
  const settingChanges = [];
  for (const e of parsed.settings) {
    const s = settingFor(e.key);
    if (s.storage.kind !== "browser" && !(s.storage.column in appSettings)) {
      problem("error", SHEET.settings, e.row, `${s.label} can't be saved yet: it needs a one-time database change (Admin shows the steps in its own section).`);
      continue;
    }
    const from = currentSettingValue(s, appSettings);
    if (from !== e.value) {
      settingChanges.push({ key: s.key, label: s.label, from, to: e.value, fromText: settingValueText(s, from), toText: settingValueText(s, e.value), device: s.storage.kind === "browser" });
    }
  }
  const changedTo = (key) => settingChanges.find((c) => c.key === key)?.to;
  const multiRound = changedTo("multiRound") ?? !!appSettings.multi_round_enabled;

  // ---- rounds ----
  const existingRounds = ctx.rounds || [];
  const existingByLabel = new Map(existingRounds.map((r) => [norm(r.label), r]));
  const currentActive = existingRounds.find((r) => r.is_active) || existingRounds[0] || null;
  let roundsToAdd = [];
  let activeRoundLabel = null; // set only when the workbook changes which round is active
  if (parsed.rounds.length > 0 && !multiRound) {
    problem("warn", SHEET.rounds, null, "The Rounds sheet was skipped because multiple rounds is off. Set \"Enable multiple rounds for this event\" to Yes on the Settings sheet to use it.");
  } else {
    roundsToAdd = parsed.rounds.filter((r) => !existingByLabel.has(norm(r.label))).map((r) => r.label);
    const act = parsed.rounds.find((r) => r.active);
    if (act && norm(act.label) !== norm(currentActive?.label)) activeRoundLabel = act.label;
  }
  const knownRoundLabels = new Set([...existingRounds.map((r) => norm(r.label)), ...roundsToAdd.map(norm)]);
  const activeAfter = activeRoundLabel ?? currentActive?.label ?? null;

  // ---- players, round by round ----
  const roundOf = (r) => {
    const asked = String(r.round ?? "").trim();
    if (!multiRound) return currentActive ? currentActive.label : null;
    if (!asked) return ctx.defaultRoundLabel || activeAfter;
    return asked;
  };
  if (!multiRound && parsed.tee.some((r) => String(r.round ?? "").trim() && norm(r.round) !== norm(currentActive?.label))) {
    problem("warn", P, null, "The Round column was ignored because multiple rounds is off. Everyone is added to the one round.");
  }

  const byRound = new Map(); // norm(label) -> { label, rows: [] }
  for (const r of parsed.tee) {
    const label = roundOf(r);
    if (!label) {
      problem("error", P, r._row, "There is no round to put this row in yet.");
      continue;
    }
    if (!knownRoundLabels.has(norm(label))) {
      problem("error", P, r._row, `Round "${label}" isn't in the Rounds sheet or in this event.`);
      continue;
    }
    if (!byRound.has(norm(label))) byRound.set(norm(label), { label: existingByLabel.get(norm(label))?.label ?? label, rows: [] });
    byRound.get(norm(label)).rows.push(r);
  }

  const ordered = [...byRound.values()].sort((a, b) => (norm(a.label) === norm(activeAfter)) - (norm(b.label) === norm(activeAfter)));
  // a player's team label ends up as their group in the LAST round uploaded, so compare against that, not row by row
  const final = new Map(); // player -> what they end up with
  for (const { rows } of ordered) {
    for (const r of rows) {
      final.set(norm(fullNameFromRow(r)), {
        handicap: readHandicap(r.handicap).value ?? 0,
        charity: String(r.charity ?? "").trim() || null,
        label: String(r.team ?? "").trim() || null,
      });
    }
  }
  const updatedNames = new Set();

  const playersByName = new Map((ctx.players || []).map((p) => [norm(p.name), p]));
  const foursomeById = new Map((ctx.foursomes || []).map((f) => [f.id, f]));
  // with Replace on, the chosen rounds' existing foursomes (and their codes) are cleared before anything is made
  const replacedRoundIds = new Set(replacing ? ordered.map((o) => existingByLabel.get(norm(o.label))?.id).filter(Boolean) : []);
  const keptFoursomes = (ctx.foursomes || []).filter((f) => !replacedRoundIds.has(f.round_id));
  const codeOwner = new Map(keptFoursomes.filter((f) => f.code).map((f) => [String(f.code).toUpperCase(), f]));
  const plannedCodes = new Map(); // code -> "Round / Foursome" in this workbook
  const multi = multiRound || (ctx.rounds || []).length > 1;

  const tee = [];
  let newPlayers = 0;
  let updatedPlayers = 0;
  const allPlayers = new Set();
  const newPlayerNames = new Set();
  for (const { label, rows } of ordered) {
    const round = existingByLabel.get(norm(label)) || null;
    const roundId = round ? round.id : null;
    const inRoundText = multi ? ` in ${label}` : "";
    const groups = new Map(); // norm(foursome) -> group
    const firstRowOf = new Map(); // norm(player) -> row number
    let changes = replacing; // would this round's part of the workbook change anything?
    for (const r of rows) {
      const name = fullNameFromRow(r);
      const team = String(r.team ?? "").trim();
      if (firstRowOf.has(norm(name))) {
        problem("error", P, r._row, `${name} is listed more than once${inRoundText} (first on row ${firstRowOf.get(norm(name))}).`);
        continue;
      }
      firstRowOf.set(norm(name), r._row);
      allPlayers.add(norm(name));
      const hc = readHandicap(r.handicap);
      if (hc.error) problem("error", P, r._row, `${name}: handicap ${hc.error}`);
      else if (hc.warn) problem("warn", P, r._row, `${name}: handicap ${hc.warn}`);
      const handicap = hc.value ?? 0;
      if (!team) {
        problem("warn", P, r._row, `${name} has no Foursome, so they're added as a player but not put in a foursome.`);
      } else {
        let g = groups.get(norm(team));
        if (!g) {
          const ex = round && !replacing ? (ctx.foursomes || []).find((f) => f.round_id === roundId && norm(f.group_name) === norm(team)) : null;
          // the first row of each foursome gives its tee time and starting hole
          let teeOk = true;
          if (isBlank(r.tee_time)) {
            problem("error", P, r._row, `Tee time is missing for foursome "${team}" (the first row of each foursome needs one).`);
            teeOk = false;
          } else if (excelTimeToDbTime(r.tee_time) === null) {
            problem("error", P, r._row, `Tee time "${r.tee_time}" for foursome "${team}" isn't a time.`);
            teeOk = false;
          }
          let hole = 1;
          if (isBlank(r.starting_hole)) {
            problem("error", P, r._row, `Starting hole is missing for foursome "${team}" (the first row of each foursome needs one).`);
          } else {
            const h = Number(r.starting_hole);
            if (Number.isInteger(h) && h >= 1 && h <= 18) hole = h;
            else problem("error", P, r._row, `Starting hole must be 1 to 18 (foursome "${team}" has "${r.starting_hole}").`);
          }
          g = { name: team, existing: ex || null, newGroup: !ex, teeTime: teeOk ? r.tee_time : null, startingHole: hole, code: null, codeChange: null, players: [], row: r._row };
          groups.set(norm(team), g);
        }
        g.players.push({ name, handicap, isNew: !playersByName.has(norm(name)) && !newPlayerNames.has(norm(name)) });
        // the foursome's code: the first one typed in its rows
        const rawCode = String(r.code ?? "").trim();
        if (rawCode && !g.codeRaw) {
          g.codeRaw = rawCode;
          g.codeRow = r._row;
        }
      }
      const ex = playersByName.get(norm(name));
      if (!ex) {
        changes = true;
        if (!newPlayerNames.has(norm(name))) {
          newPlayerNames.add(norm(name));
          newPlayers += 1;
        }
      } else {
        // compared with what they end up with after every round is uploaded, not row by row
        const end = final.get(norm(name));
        if (clampInt(ex.handicap, 0) !== end.handicap || (ex.charity || null) !== end.charity || (ex.team_label || null) !== end.label) {
          changes = true;
          if (!updatedNames.has(norm(name))) {
            updatedNames.add(norm(name));
            updatedPlayers += 1;
          }
        }
      }
    }

    // foursomes: size and codes
    for (const g of groups.values()) {
      if (g.newGroup) changes = true;
      if (g.players.length !== 4) problem("warn", P, g.row, `Foursome "${g.name}"${inRoundText} has ${g.players.length} player${g.players.length === 1 ? "" : "s"} (a full foursome has 4).`);
      if (g.codeRaw) {
        const code = cleanCode(g.codeRaw);
        if (code.length !== CODE_LENGTH || code !== g.codeRaw.toUpperCase()) {
          problem("error", P, g.codeRow, `"${g.name}": the code "${g.codeRaw}" needs exactly ${CODE_LENGTH} letters or numbers.`);
        } else if (plannedCodes.has(code)) {
          problem("error", P, g.codeRow, `The code ${code} is used by both ${plannedCodes.get(code)} and ${label} / ${g.name}.`);
        } else {
          const owner = codeOwner.get(code);
          if (owner && owner.id !== g.existing?.id) {
            const r = (ctx.rounds || []).find((x) => x.id === owner.round_id);
            problem("error", P, g.codeRow, `The code ${code} is already used by "${owner.group_name}"${r && (ctx.rounds || []).length > 1 ? ` (${r.label})` : ""}.`);
          } else {
            plannedCodes.set(code, `${label} / ${g.name}`);
            g.code = code;
            if (g.existing && String(g.existing.code).toUpperCase() !== code) {
              g.codeChange = { from: g.existing.code, to: code };
              changes = true;
            }
          }
        }
      }
    }

    // players who are in another foursome of this round now
    const moves = [];
    if (round && !replacing) {
      const inRound = (ctx.foursomePlayers || []).filter((fp) => foursomeById.get(fp.foursome_id)?.round_id === roundId);
      for (const g of groups.values()) {
        for (const p of g.players) {
          const ex = playersByName.get(norm(p.name));
          if (!ex) continue;
          const there = inRound.find((fp) => fp.player_id === ex.id);
          const from = there && foursomeById.get(there.foursome_id);
          if (from && norm(from.group_name) !== norm(g.name)) moves.push({ player: p.name, from: from.group_name, to: g.name });
          if (!there && g.existing) changes = true; // in the event already, but not yet in this foursome
        }
      }
    }
    if (moves.length > 0) changes = true;
    const clearing = replacing && round ? (ctx.foursomes || []).filter((f) => f.round_id === roundId).length : 0;
    tee.push({ roundLabel: label, roundId, rows, groups: [...groups.values()], moves, changes, clearing });
  }

  // ---- games (made after the players, because a team game's teams come from the foursomes) ----
  const lastTee = tee[tee.length - 1];
  const pool = lastTee
    ? lastTee.groups.map((g) => ({ label: g.name, members: g.players.map((p) => ({ name: p.name, handicap: p.handicap })) }))
    : teamPool(ctx.players || [], ctx.foursomes || [], ctx.foursomePlayers || [], currentActive?.id).teams.map((t) => ({ label: t.label, members: t.members.map((m) => ({ name: m.name, handicap: m.handicap })) }));
  const sideRows = tee.flatMap((t) => t.rows.map((r) => ({ name: fullNameFromRow(r), side: String(r.side ?? "").trim(), row: r._row })));
  const gamePlan = planGames(parsed.games || [], { existingGames: ctx.games || [], matchReady: ctx.matchReady !== false, pool, sideRows });
  problems.push(...gamePlan.problems);
  const newGames = gamePlan.games.filter((g) => g.action === "create");
  const multiGameOn = changedTo("multiGame") ?? !!appSettings.multi_game_enabled;
  if (newGames.length > 0 && !multiGameOn && (ctx.games || []).length + newGames.length > 1) {
    problem("warn", SHEET.games, null, "More than one game is set up, but \"Enable multiple games for this event\" is No, so Admin's Add Game builder stays hidden. Set it to Yes on the Settings sheet to keep adding games there.");
  }

  const errors = problems.filter((p) => p.level === "error");
  const warnings = problems.filter((p) => p.level !== "error");
  const counts = {
    settings: settingChanges.length,
    roundsAdded: roundsToAdd.length,
    groups: tee.reduce((n, t) => n + t.groups.length, 0),
    newGroups: tee.reduce((n, t) => n + t.groups.filter((g) => g.newGroup).length, 0),
    people: tee.reduce((n, t) => n + t.rows.length, 0),
    players: allPlayers.size,
    newPlayers,
    updatedPlayers,
    moves: tee.reduce((n, t) => n + t.moves.length, 0),
    codeChanges: tee.reduce((n, t) => n + t.groups.filter((g) => g.codeChange).length, 0),
    cleared: tee.reduce((n, t) => n + t.clearing, 0),
    newGames: newGames.length,
    existingGames: gamePlan.games.length - newGames.length,
  };
  const nothingToDo = settingChanges.length === 0 && roundsToAdd.length === 0 && !activeRoundLabel && tee.every((t) => !t.changes) && newGames.length === 0;
  return { settingChanges, roundsToAdd, activeRoundLabel, multiRound, replace: replacing, tee, games: gamePlan.games, counts, problems, errors, warnings, ok: errors.length === 0, nothingToDo };
}
