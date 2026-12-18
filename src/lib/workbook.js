// The tournament workbook: what its sheets and columns are, how a filled-in one is read and checked, and the plan of what
// uploading it would change (shown as a preview before anything is saved). Pure functions, no React and no network.
// Tested in tests/workbook.test.mjs. The Excel file itself is read/written elsewhere (features/import).

import { normalizeDrinking } from "./drinks.js";
import { clampInt } from "./golf.js";
import { listLabel, settingFor, workbookSettings } from "./settingsRegistry.js";
import { fullNameFromRow } from "./teeSheet.js";
import { CODE_LENGTH, cleanCode } from "./util.js";

export const SHEET = { settings: "Settings", rounds: "Rounds", teeSheet: "Tee Sheet", guide: "How to fill this in" };

/** [heading, key] for every column of the Tee Sheet. The first seven are the original columns; Code and Round are optional. */
export const TEE_COLUMNS = [
  ["Team", "team"],
  ["Tee Time", "tee_time"],
  ["Starting Hole", "starting_hole"],
  ["First Name", "first_name"],
  ["Last Name", "last_name"],
  ["Handicap", "handicap"],
  ["Charity", "charity"],
  ["Code", "code"],
  ["Round", "round"],
];
export const SETTINGS_COLUMNS = ["Section", "Setting", "Value", "Default", "Allowed values", "Notes", "Key"];
export const ROUNDS_COLUMNS = ["Round", "Active"];

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const normLoose = (s) => norm(s).replace(/[_-]/g, " ");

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

const YES = new Set(["yes", "y", "true", "on", "1"]);
const NO = new Set(["no", "n", "false", "off", "0"]);

/** Reads what was typed for a setting. { skip } for blank, { value } when fine, { error } in plain words. */
export function coerceSetting(s, raw) {
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) return { skip: true };
  if (s.type === "yesno") {
    const t = typeof raw === "boolean" ? (raw ? "yes" : "no") : norm(raw);
    if (YES.has(t)) return { value: true };
    if (NO.has(t)) return { value: false };
    return { error: `"${raw}" isn't Yes or No.` };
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
    const t = String(raw).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(t) ? { value: t } : { error: `"${raw}" isn't a date like 2026-07-04.` };
  }
  const t = String(raw).trim();
  if (s.storage.nullMeansDefault && norm(t) === "(none)") return { value: "" };
  return { value: t };
}

/** A value as people read it: Yes/No, a list choice's label, "(none)" for blank text. */
export function settingValueText(s, v) {
  if (s.type === "yesno") return v ? "Yes" : "No";
  if (s.type === "list") return listLabel(s.key, v);
  return v === "" ? "(none)" : String(v);
}

/** The value in effect now for a setting, given the saved app_settings row. */
export function currentSettingValue(s, appSettings) {
  const row = appSettings || {};
  if (s.storage.kind === "json") return normalizeDrinking(row[s.storage.column])[s.storage.field];
  const v = row[s.storage.column];
  if (v === undefined || v === null) return s.default;
  if (s.type === "text" && v === "" && !s.storage.nullMeansDefault) return s.default;
  return v;
}

/** The app_settings columns to write for a list of changes ({ key, to }). JSON columns keep the fields that aren't changing. */
export function buildSettingsUpdate(changes, appSettings) {
  const update = {};
  for (const ch of changes) {
    const s = settingFor(ch.key);
    if (s.storage.kind === "column") update[s.storage.column] = ch.to;
    else update[s.storage.column] = { ...(update[s.storage.column] ?? (appSettings || {})[s.storage.column] ?? {}), [s.storage.field]: ch.to };
  }
  if (update.drinking) update.drinking = normalizeDrinking(update.drinking);
  return update;
}

// ------------------------------------------------------------------------------------------------------------------
// Reading a filled-in workbook

/** A row's handicap: blank is 0; otherwise a whole number from 0 to 54. { value } or { error }. (Plus handicaps are added in Admin.) */
export function readHandicap(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return { value: 0 };
  const t = String(raw).trim();
  const n = Number(t);
  if (t.startsWith("+")) return { error: `"${t}" looks like a plus handicap. Plus handicaps can't be imported; add them in Admin → Players & Groups.` };
  if (!Number.isInteger(n) || n < 0 || n > 54) return { error: `"${t}" isn't a whole number from 0 to 54.` };
  return { value: n };
}

/**
 * Which sheet of an uploaded file is the Tee Sheet: the one named that; otherwise the first sheet that isn't one of the
 * workbook's other sheets (so an old one-sheet file, whatever its sheet is called, still works). null if there isn't one.
 */
export function teeSheetName(names) {
  const exact = names.find((n) => norm(n) === norm(SHEET.teeSheet));
  if (exact) return exact;
  const others = [SHEET.settings, SHEET.rounds, SHEET.guide].map(norm);
  return names.find((n) => !others.includes(norm(n))) ?? null;
}

const findSheet = (sheets, name) => {
  const k = Object.keys(sheets).find((n) => norm(n) === norm(name));
  return k ? sheets[k] : null;
};

/**
 * `sheets` = { sheetName: [row objects keyed by tidied headings (first_name, tee_time, ...), each with _row = its Excel row] }.
 * Returns what was found, plus problems: { level: "error" | "warn", sheet, row, text }.
 */
export function parseWorkbook(sheets) {
  const problems = [];
  const problem = (level, sheet, row, text) => problems.push({ level, sheet, row, text });

  // ---- Settings ----
  const settings = [];
  const byKey = new Map(workbookSettings().map((s) => [norm(s.key), s]));
  const byLabel = new Map(workbookSettings().map((s) => [norm(s.label), s]));
  const settingRows = findSheet(sheets, SHEET.settings) || [];
  const seen = new Set();
  for (const r of settingRows) {
    const key = norm(r.key);
    const label = norm(r.setting);
    if (!key && !label) continue;
    const s = byKey.get(key) || byLabel.get(label);
    const typed = r.value;
    const blank = typed === undefined || typed === null || (typeof typed === "string" && typed.trim() === "");
    if (!s) {
      if (!blank) problem("warn", SHEET.settings, r._row, `"${r.setting || r.key}" isn't a setting this version knows, so it was skipped.`);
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

  // ---- Tee Sheet (a file with just one sheet, like the old template, is read as the Tee Sheet) ----
  const teeName = teeSheetName(Object.keys(sheets));
  const teeRows = teeName ? sheets[teeName] : [];
  const tee = [];
  for (const r of teeRows) {
    const name = fullNameFromRow(r);
    const team = String(r.team ?? "").trim();
    if (!name && !team) continue;
    if (!name) {
      problem("warn", SHEET.teeSheet, r._row, `Team "${team}" has a row with no name, so it was skipped.`);
      continue;
    }
    tee.push(r);
  }

  return { settings, rounds, tee, problems };
}

// ------------------------------------------------------------------------------------------------------------------
// What uploading it would do

/**
 * `ctx` = the event as it is now: { appSettings, rounds, foursomes, players, foursomePlayers }.
 * Returns a plan that can be shown as a preview and then applied: setting changes, rounds to add, and for each round
 * the groups (with codes) and players. `problems` with level "error" mean it must not be applied.
 */
export function planWorkbook(parsed, ctx) {
  const problems = [...parsed.problems];
  const problem = (level, sheet, row, text) => problems.push({ level, sheet, row, text });
  const appSettings = ctx.appSettings || {};

  // ---- settings ----
  const settingChanges = [];
  for (const e of parsed.settings) {
    const s = settingFor(e.key);
    if (s.storage.kind !== "browser" && !(s.storage.column in appSettings)) {
      problem("error", SHEET.settings, e.row, `${s.label} can't be saved yet: it needs a one-time database change (Admin shows the steps in its own section).`);
      continue;
    }
    const from = currentSettingValue(s, appSettings);
    if (from !== e.value) settingChanges.push({ key: s.key, label: s.label, from, to: e.value, fromText: settingValueText(s, from), toText: settingValueText(s, e.value) });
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

  // ---- tee sheet, round by round ----
  const roundOf = (r) => {
    const asked = String(r.round ?? "").trim();
    if (!multiRound) return currentActive ? currentActive.label : null;
    if (!asked) return activeAfter;
    return asked;
  };
  if (!multiRound && parsed.tee.some((r) => String(r.round ?? "").trim() && norm(r.round) !== norm(currentActive?.label))) {
    problem("warn", SHEET.teeSheet, null, "The Round column was ignored because multiple rounds is off. Everyone is added to the one round.");
  }

  const byRound = new Map(); // norm(label) -> { label, rows: [] }
  for (const r of parsed.tee) {
    const label = roundOf(r);
    if (!label) {
      problem("error", SHEET.teeSheet, r._row, "There is no round to put this row in yet.");
      continue;
    }
    if (!knownRoundLabels.has(norm(label))) {
      problem("error", SHEET.teeSheet, r._row, `Round "${label}" isn't in the Rounds sheet or in this event.`);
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
  const codeOwner = new Map((ctx.foursomes || []).filter((f) => f.code).map((f) => [String(f.code).toUpperCase(), f]));
  const plannedCodes = new Map(); // code -> "Round / Group" in this workbook

  const tee = [];
  let newPlayers = 0;
  let updatedPlayers = 0;
  const newPlayerNames = new Set();
  for (const { label, rows } of ordered) {
    const round = existingByLabel.get(norm(label)) || null;
    const roundId = round ? round.id : null;
    const groups = new Map(); // norm(team) -> group
    const seenInRound = new Map(); // norm(player) -> team
    let changes = false; // would this round's part of the workbook change anything?
    for (const r of rows) {
      const name = fullNameFromRow(r);
      const team = String(r.team ?? "").trim();
      const hc = readHandicap(r.handicap);
      if (hc.error) problem("error", SHEET.teeSheet, r._row, `${name}: handicap ${hc.error}`);
      const handicap = hc.value ?? 0;
      if (!team) {
        problem("warn", SHEET.teeSheet, r._row, `${name} has no Team, so they're added as a player but not put in a group.`);
      } else {
        const prev = seenInRound.get(norm(name));
        if (prev && prev !== norm(team)) problem("error", SHEET.teeSheet, r._row, `${name} is in two groups in ${label}.`);
        seenInRound.set(norm(name), norm(team));
        let g = groups.get(norm(team));
        if (!g) {
          const ex = round ? (ctx.foursomes || []).find((f) => f.round_id === roundId && norm(f.group_name) === norm(team)) : null;
          const hole = Number(r.starting_hole);
          if (String(r.starting_hole ?? "").trim() !== "" && !(hole >= 1 && hole <= 18)) problem("warn", SHEET.teeSheet, r._row, `"${team}": starting hole "${r.starting_hole}" isn't 1 to 18, so it becomes 1.`);
          g = { name: team, existing: ex || null, newGroup: !ex, teeTime: r.tee_time, startingHole: hole >= 1 && hole <= 18 ? Math.trunc(hole) : 1, code: null, codeChange: null, players: [], row: r._row };
          groups.set(norm(team), g);
        }
        g.players.push({ name, handicap, isNew: !playersByName.has(norm(name)) && !newPlayerNames.has(norm(name)) });
        // the group's code: the first one typed in its rows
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

    // codes
    for (const g of groups.values()) {
      if (g.newGroup) changes = true;
      if (g.codeRaw) {
        const code = cleanCode(g.codeRaw);
        if (code.length !== CODE_LENGTH || code !== g.codeRaw.toUpperCase()) {
          problem("error", SHEET.teeSheet, g.codeRow, `"${g.name}": the code "${g.codeRaw}" needs exactly ${CODE_LENGTH} letters or numbers.`);
        } else if (plannedCodes.has(code)) {
          problem("error", SHEET.teeSheet, g.codeRow, `The code ${code} is used by both ${plannedCodes.get(code)} and ${label} / ${g.name}.`);
        } else {
          const owner = codeOwner.get(code);
          if (owner && owner.id !== g.existing?.id) {
            const r = (ctx.rounds || []).find((x) => x.id === owner.round_id);
            problem("error", SHEET.teeSheet, g.codeRow, `The code ${code} is already used by "${owner.group_name}"${r && (ctx.rounds || []).length > 1 ? ` (${r.label})` : ""}.`);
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

    // players who are in another group of this round now
    const moves = [];
    if (round) {
      const inRound = (ctx.foursomePlayers || []).filter((fp) => foursomeById.get(fp.foursome_id)?.round_id === roundId);
      for (const g of groups.values()) {
        for (const p of g.players) {
          const ex = playersByName.get(norm(p.name));
          if (!ex) continue;
          const there = inRound.find((fp) => fp.player_id === ex.id);
          const from = there && foursomeById.get(there.foursome_id);
          if (from && norm(from.group_name) !== norm(g.name)) moves.push({ player: p.name, from: from.group_name, to: g.name });
          if (!there && g.existing) changes = true; // in the event already, but not yet in this group
        }
      }
    }
    if (moves.length > 0) changes = true;
    tee.push({ roundLabel: label, roundId, rows, groups: [...groups.values()], moves, changes });
  }

  const errors = problems.filter((p) => p.level === "error");
  const counts = {
    settings: settingChanges.length,
    roundsAdded: roundsToAdd.length,
    groups: tee.reduce((n, t) => n + t.groups.length, 0),
    newGroups: tee.reduce((n, t) => n + t.groups.filter((g) => g.newGroup).length, 0),
    people: tee.reduce((n, t) => n + t.rows.length, 0),
    newPlayers,
    updatedPlayers,
    moves: tee.reduce((n, t) => n + t.moves.length, 0),
    codeChanges: tee.reduce((n, t) => n + t.groups.filter((g) => g.codeChange).length, 0),
  };
  const nothingToDo = settingChanges.length === 0 && roundsToAdd.length === 0 && !activeRoundLabel && tee.every((t) => !t.changes);
  return { settingChanges, roundsToAdd, activeRoundLabel, multiRound, tee, counts, problems, errors, ok: errors.length === 0, nothingToDo };
}
