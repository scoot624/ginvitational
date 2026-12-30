// The workbook's Games sheet: one row per game. Reading it, checking it, and working out what uploading it would create.
// Pure functions, no React and no network. Tested in tests/workbookGames.test.mjs.
//
// A game in the sheet is described with the same choices Admin → Add Game offers (type, handicap %, counting rule,
// scramble %, segments, sides, points), checked with the same rules, and saved through lib/gameBuilder.

import { gameInsertFromSpec } from "./gameBuilder.js";
import {
  GAME_FORMAT_LABELS,
  GAME_FORMAT_TEAM_SIZE,
  GAME_PRESETS,
  SCRAMBLE_DEFAULT_PCTS,
  SEGMENT_FORMAT_OPTIONS,
  isMatchFormat,
  isSharedBallFormat,
  isTeamFormat,
  segmentOptionsFor,
} from "./gameConfig.js";
import { HANDICAP_MODES } from "./matchPlay.js";
import { teamGroupsForSize } from "./teamBuilder.js";

export const GAMES_SHEET = "Games";

/** [heading, what it holds] for the Games sheet, in order. */
export const GAMES_COLUMNS = [
  ["Game", "name"],
  ["Type", "type"],
  ["Handicap %", "handicap_pct"],
  ["Counting", "counting"],
  ["Scramble %", "scramble_pct"],
  ["Team size", "team_size"],
  ["Segments", "segments"],
  ["Side A", "side_a"],
  ["Side B", "side_b"],
  ["Match handicap", "match_handicap"],
  ["Points for a win", "points_win"],
  ["Points for a half", "points_half"],
];

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const normLoose = (s) => norm(s).replace(/[_-]/g, " ");
const isBlank = (v) => v === undefined || v === null || String(v).trim() === "";

// A column's possible headings once tidied (spaces become underscores)
const HEADINGS = {
  name: ["game", "game_name", "name"],
  type: ["type", "game_type", "format"],
  handicap_pct: ["handicap_%", "handicap_pct", "handicap_percent", "handicap_percentage", "handicap"],
  counting: ["counting", "counting_rule"],
  scramble_pct: ["scramble_%", "scramble_pct", "scramble_percent", "scramble"],
  team_size: ["team_size", "teamsize"],
  segments: ["segments", "segment"],
  side_a: ["side_a", "side_a_name"],
  side_b: ["side_b", "side_b_name"],
  match_handicap: ["match_handicap", "match_handicap_mode", "handicap_mode"],
  points_win: ["points_for_a_win", "points_win", "win_points", "points_per_win"],
  points_half: ["points_for_a_half", "points_half", "half_points", "points_per_half"],
};
const read = (r, field) => {
  for (const h of HEADINGS[field]) if (!isBlank(r[h])) return r[h];
  return "";
};

const FORMAT_BY_NAME = new Map(Object.entries(GAME_FORMAT_LABELS).flatMap(([key, label]) => [[normLoose(label), key], [normLoose(key), key]]));
const MODE_BY_NAME = new Map(Object.entries(HANDICAP_MODES).flatMap(([key, label]) => [[normLoose(label), key], [normLoose(key), key]]));
const SEGMENT_NAMES = new Map([
  ["scramble", "scramble"],
  ["better ball", "best_ball"],
  ["best ball", "best_ball"],
  ["total score", "combined"],
  ["combined", "combined"],
  ["combined score", "combined"],
  ["alternate shot", "alt_shot"],
  ["alt shot", "alt_shot"],
]);

/** The choices the Type column accepts, as written in the template's dropdown. */
export const GAME_TYPE_NAMES = Object.values(GAME_FORMAT_LABELS);
/** The Match handicap column's choices. */
export const MATCH_HANDICAP_NAMES = Object.values(HANDICAP_MODES);
/** The Counting column's choices (Better Ball games). */
export const COUNTING_NAMES = [...new Set([...GAME_PRESETS.better_ball_2, ...GAME_PRESETS.better_ball_4].map((p) => p.label))];

// which columns each kind of game reads (a filled column that isn't read is flagged, not silently dropped)
const READS = {
  individual_net: [],
  individual_gross: [],
  better_ball_2: ["handicap_pct", "counting"],
  better_ball_4: ["handicap_pct", "counting"],
  scramble_2: ["scramble_pct"],
  scramble_4: ["scramble_pct"],
  alt_shot_2: ["scramble_pct"],
  composite: ["team_size", "segments"],
  match_play: ["handicap_pct", "match_handicap", "points_win", "points_half"],
  ryder_cup: ["handicap_pct", "match_handicap", "points_win", "points_half", "side_a", "side_b"],
};
const COLUMN_LABEL = Object.fromEntries(GAMES_COLUMNS.map(([h, k]) => [k, h]));

/** The preset a Counting value names for this format, or null. Blank means the format's first preset. */
function presetFor(format, typed) {
  const list = GAME_PRESETS[format] || [];
  if (isBlank(typed)) return list[0] || null;
  const t = normLoose(typed).replace(/\s+/g, "");
  return list.find((p) => normLoose(p.label).replace(/\s+/g, "") === t || normLoose(p.key).replace(/\s+/g, "") === t) || null;
}

/** "35/15" or "35, 15" as numbers; null if it isn't a list of numbers. */
function readPercents(raw) {
  const parts = String(raw).split(/[/,;\s]+/).filter(Boolean);
  if (parts.length === 0) return null;
  const nums = parts.map((p) => Number(p.replace(/%$/, "")));
  return nums.every((n) => Number.isFinite(n)) ? nums : null;
}

/**
 * "1-6 Scramble; 7-12 Better Ball; 13-18 Total Score" as segments. A Scramble can end with its handicap percentages ("1-6 Scramble 35/15"),
 * any other segment with its handicap ("7-12 Better Ball 90%"). Returns { segments, problems: [text] }.
 */
export function parseSegments(raw, teamSize) {
  const problems = [];
  const segments = [];
  const allowed = new Set(segmentOptionsFor(teamSize).map(([k]) => k));
  for (const part of String(raw).split(/[;\n]+/).map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)\s*(?:-|–|to)\s*(\d+)\s+(.+)$/i);
    if (!m) {
      problems.push(`"${part}" isn't a segment. Write it like "1-6 Scramble".`);
      continue;
    }
    const from = Number(m[1]);
    const to = Number(m[2]);
    if (from < 1 || to > 18 || from > to) {
      problems.push(`"${part}": the holes must be 1 to 18, lowest first.`);
      continue;
    }
    let rest = m[3].trim();
    let pcts = null;
    const tail = rest.match(/^(.*?)\s+(\d+(?:\s*[/,]\s*\d+)*)\s*%?$/);
    if (tail && SEGMENT_NAMES.has(normLoose(tail[1]))) {
      rest = tail[1];
      pcts = readPercents(tail[2]);
    }
    const key = SEGMENT_NAMES.get(normLoose(rest));
    if (!key) {
      problems.push(`"${part}": "${rest}" isn't a segment type (Scramble, Better Ball, Total Score or Alternate Shot).`);
      continue;
    }
    if (!allowed.has(key)) {
      problems.push(`"${part}": ${SEGMENT_FORMAT_OPTIONS[key].label.split(" (")[0]} isn't available for a team of ${teamSize}.`);
      continue;
    }
    const seg = { fromHole: from, toHole: to, formatKey: key, handicapPct: 100, lowPct: 35, highPct: 15 };
    if (pcts) {
      if (SEGMENT_FORMAT_OPTIONS[key].kind === "shared") {
        if (pcts.length !== 2) {
          problems.push(`"${part}": a Scramble takes two percentages, lowest handicap first (like 35/15).`);
          continue;
        }
        [seg.lowPct, seg.highPct] = pcts;
      } else if (pcts.length === 1) {
        seg.handicapPct = pcts[0];
      } else {
        problems.push(`"${part}": give one handicap percentage (like 90%).`);
        continue;
      }
    }
    segments.push(seg);
  }
  return { segments, problems };
}

/** Holes 1-18 that no segment covers. */
export function uncoveredHoles(segments) {
  const covered = new Set();
  for (const s of segments) for (let h = s.fromHole; h <= s.toHole; h++) covered.add(h);
  return Array.from({ length: 18 }, (_, i) => i + 1).filter((h) => !covered.has(h));
}

/**
 * Reads the Games sheet's rows. Returns { specs, problems } where each spec describes one game to create
 * ({ row, name, format, handicapPct, counting, scramblePcts, teamSize, segments, matchMode, pointsWin, pointsHalf, sideA, sideB })
 * and `problems` are { level: "error" | "warn", sheet, row, text }.
 */
export function parseGameRows(rows) {
  const problems = [];
  const problem = (level, row, text) => problems.push({ level, sheet: GAMES_SHEET, row, text });
  const specs = [];
  const seen = new Map();
  for (const r of rows || []) {
    if (Object.entries(r).every(([k, v]) => k === "_row" || isBlank(v))) continue;
    const row = r._row;
    const typeText = String(read(r, "type")).trim();
    if (!typeText) {
      problem("error", row, "Type is missing. Choose one from the list.");
      continue;
    }
    const format = FORMAT_BY_NAME.get(normLoose(typeText));
    if (!format) {
      problem("error", row, `"${typeText}" isn't a game type. Choose one from the list: ${GAME_TYPE_NAMES.join(", ")}.`);
      continue;
    }
    const name = String(read(r, "name")).trim() || GAME_FORMAT_LABELS[format];
    if (seen.has(norm(name))) {
      problem("error", row, `There are two games called "${name}" (the first is on row ${seen.get(norm(name))}). Give each its own name.`);
      continue;
    }
    seen.set(norm(name), row);
    const label = `${name}`;
    const err = (text) => problem("error", row, `${label}: ${text}`);
    const warn = (text) => problem("warn", row, `${label}: ${text}`);
    const before = problems.length;

    // filled columns this kind of game doesn't read
    for (const [, field] of GAMES_COLUMNS) {
      if (field === "name" || field === "type" || READS[format].includes(field)) continue;
      if (!isBlank(read(r, field))) warn(`${COLUMN_LABEL[field]} isn't used by ${GAME_FORMAT_LABELS[format]} (ignored).`);
    }

    const spec = { row, name, format, handicapPct: 100, sortOrder: 0 };

    // handicap % (Better Ball and the match games)
    if (READS[format].includes("handicap_pct")) {
      const typed = read(r, "handicap_pct");
      const fallback = isMatchFormat(format) ? 100 : GAME_PRESETS[format][0].handicapPct;
      if (isBlank(typed)) spec.handicapPct = fallback;
      else {
        const n = Number(String(typed).trim().replace(/%$/, ""));
        if (!Number.isFinite(n) || n < 1 || n > 200 || n !== Math.trunc(n)) err(`Handicap % must be a whole number from 1 to 200 (it says "${typed}").`);
        else spec.handicapPct = n;
      }
    } else if (GAME_PRESETS[format]) {
      spec.handicapPct = GAME_PRESETS[format][0].handicapPct;
    }

    // counting rule
    if (GAME_PRESETS[format]) {
      const preset = READS[format].includes("counting") ? presetFor(format, read(r, "counting")) : GAME_PRESETS[format][0];
      if (!preset) err(`"${read(r, "counting")}" isn't a counting rule for ${GAME_FORMAT_LABELS[format]}. Choose one of: ${GAME_PRESETS[format].map((p) => p.label).join(", ")}.`);
      else spec.counting = { scoresCounted: preset.scoresCounted, slots: preset.slots };
      spec.countingLabel = preset?.label;
    }

    // scramble / alternate shot handicap %
    if (isSharedBallFormat(format)) {
      const size = GAME_FORMAT_TEAM_SIZE[format];
      const typed = read(r, "scramble_pct");
      if (isBlank(typed)) spec.scramblePcts = SCRAMBLE_DEFAULT_PCTS[format];
      else {
        const nums = readPercents(typed);
        if (!nums || nums.length !== size) err(`Scramble % needs ${size} numbers, lowest handicap first (like ${SCRAMBLE_DEFAULT_PCTS[format].join("/")}). It says "${typed}".`);
        else if (nums.some((n) => n < 0 || n > 100 || n !== Math.trunc(n))) err("Scramble % numbers must be whole numbers from 0 to 100.");
        else spec.scramblePcts = nums;
      }
    }

    // multi-format round
    if (format === "composite") {
      const sizeText = String(read(r, "team_size")).trim();
      const size = Number(sizeText);
      if (!sizeText) err("Team size is missing. A Multi-Format Round is for teams of 2 or 4.");
      else if (size !== 2 && size !== 4) err(`Team size must be 2 or 4 (it says "${sizeText}").`);
      else {
        spec.teamSize = size;
        const typed = read(r, "segments");
        if (isBlank(typed)) err('Segments are missing. Write them like "1-6 Scramble; 7-12 Better Ball; 13-18 Total Score".');
        else {
          const parsed = parseSegments(typed, size);
          parsed.problems.forEach(err);
          if (parsed.problems.length === 0) {
            spec.segments = parsed.segments;
            const gaps = uncoveredHoles(parsed.segments);
            if (gaps.length > 0) warn(`holes ${gaps.length > 4 ? `${gaps.slice(0, 4).join(", ")} and ${gaps.length - 4} more` : gaps.join(", ")} aren't in any segment, so they don't count.`);
          }
        }
      }
    }

    // match play / ryder cup
    if (isMatchFormat(format)) {
      const modeText = read(r, "match_handicap");
      spec.matchMode = isBlank(modeText) ? "off_lowest" : MODE_BY_NAME.get(normLoose(modeText));
      if (!spec.matchMode) err(`"${modeText}" isn't a Match handicap. Choose one of: ${MATCH_HANDICAP_NAMES.join(", ")}.`);
      const win = isBlank(read(r, "points_win")) ? 1 : Number(read(r, "points_win"));
      const half = isBlank(read(r, "points_half")) ? 0.5 : Number(read(r, "points_half"));
      if (!(win > 0)) err("Points for a win must be above 0.");
      if (!(half >= 0)) err("Points for a half must be 0 or more.");
      spec.pointsWin = win;
      spec.pointsHalf = half;
      if (format === "ryder_cup") {
        spec.sideA = String(read(r, "side_a")).trim() || "USA";
        spec.sideB = String(read(r, "side_b")).trim() || "Europe";
        if (norm(spec.sideA) === norm(spec.sideB)) err("The two sides need different names.");
      }
    }

    if (problems.slice(before).some((p) => p.level === "error")) continue;
    spec.isTeam = isTeamFormat(format);
    spec.teamSize = spec.teamSize || GAME_FORMAT_TEAM_SIZE[format] || null;
    specs.push(spec);
  }
  return { specs, problems };
}

/**
 * What uploading the Games sheet would do. `specs` from parseGameRows. ctx:
 *   existingGames [{ name, format }]
 *   matchReady    the database has what Match Play / Ryder Cup need
 *   pool          [{ label, members: [{ name, handicap }] }]   the foursomes (teams are made from these)
 *   sideRows      [{ name, side, row }]   every Players row's player and Side value
 *   playersInFile number of players in the file
 * Returns { games, problems } where each game is { row, name, format, formatLabel, action: "create" | "exists", spec, lines: [text],
 * sideA: [names], sideB: [names], teams: n }.
 */
export function planGames(specs, ctx) {
  const problems = [];
  const problem = (level, row, text) => problems.push({ level, sheet: GAMES_SHEET, row, text });
  const existing = new Map((ctx.existingGames || []).map((g) => [norm(g.name), g]));
  const games = [];
  let order = (ctx.existingGames || []).length;

  const ryders = specs.filter((s) => s.format === "ryder_cup" && !existing.has(norm(s.name)));
  const sideRows = (ctx.sideRows || []).filter((r) => !isBlank(r.side));
  // one player, one side: a person on two rows with different sides is a mistake
  const sideOfPlayer = new Map();
  for (const r of sideRows) {
    const prev = sideOfPlayer.get(norm(r.name));
    if (prev && norm(prev.side) !== norm(r.side)) problem("error", null, `${r.name} is on side "${prev.side}" on row ${prev.row} but "${r.side}" on row ${r.row} of the Players sheet. A player has one side.`);
    else if (!prev) sideOfPlayer.set(norm(r.name), r);
  }
  const knownSides = new Set(ryders.flatMap((s) => [norm(s.sideA), norm(s.sideB)]));
  if (ryders.length > 0) {
    for (const r of sideRows) {
      if (!knownSides.has(norm(r.side))) problem("error", null, `Players row ${r.row}: the Side "${r.side}" isn't one of the Ryder Cup's sides (${[...new Set(ryders.flatMap((s) => [s.sideA, s.sideB]))].join(" or ")}).`);
    }
  } else if (sideRows.length > 0) {
    problem("warn", null, "The Side column on the Players sheet isn't used because there's no new Ryder Cup on the Games sheet (ignored).");
  }

  for (const spec of specs) {
    const formatLabel = GAME_FORMAT_LABELS[spec.format];
    const row = spec.row;
    const old = existing.get(norm(spec.name));
    if (old) {
      games.push({ row, name: spec.name, format: spec.format, formatLabel, action: "exists", spec, lines: [`Already in this event${old.format !== spec.format ? ` (as a ${GAME_FORMAT_LABELS[old.format] || old.format})` : ""}, so it is left as it is.`] });
      if (old.format !== spec.format) problem("warn", row, `${spec.name}: already exists as a ${GAME_FORMAT_LABELS[old.format] || old.format}, so this row is skipped. Use a different name to make a new game.`);
      continue;
    }
    spec.sortOrder = order++;
    const entry = { row, name: spec.name, format: spec.format, formatLabel, action: "create", spec, lines: [] };
    if (isMatchFormat(spec.format) && !ctx.matchReady) {
      problem("error", row, `${spec.name}: ${formatLabel} needs a one-time database change that hasn't been made yet (Admin → Games shows the steps).`);
    }
    if (spec.isTeam) {
      const size = spec.teamSize;
      const teams = teamGroupsForSize(ctx.pool || [], size, "balanced").filter((g) => g.members.length > 0);
      entry.teams = teams.length;
      if (teams.length === 0) problem("error", row, `${spec.name}: there are no teams to build from. Put players in foursomes on the Players sheet first.`);
      else {
        const off = teams.filter((t) => t.members.length !== size);
        entry.lines.push(`${teams.length} team${teams.length === 1 ? "" : "s"} of ${size}, made from the foursomes`);
        if (off.length > 0) problem("warn", row, `${spec.name}: ${off.length} team${off.length === 1 ? " doesn't" : "s don't"} have exactly ${size} players (${off.slice(0, 3).map((t) => `${t.label}: ${t.members.length}`).join(", ")}${off.length > 3 ? ", ..." : ""}).`);
      }
    }
    if (spec.format === "ryder_cup") {
      const inSide = (side) => sideRows.filter((r) => norm(r.side) === norm(side) && sideOfPlayer.get(norm(r.name)) === r).map((r) => r.name);
      entry.sideA = [...new Set(inSide(spec.sideA))];
      entry.sideB = [...new Set(inSide(spec.sideB))];
      for (const [name, list] of [[spec.sideA, entry.sideA], [spec.sideB, entry.sideB]]) {
        if (list.length === 0) problem("error", row, `${spec.name}: nobody is on ${name}. Type ${name} in the Side column of the Players sheet for each of its players.`);
      }
      if (entry.sideA.length > 0 && entry.sideB.length > 0) {
        entry.lines.push(`${spec.sideA} (${entry.sideA.length}) vs ${spec.sideB} (${entry.sideB.length})`);
        if (entry.sideA.length !== entry.sideB.length) problem("warn", row, `${spec.name}: the sides aren't the same size (${spec.sideA} ${entry.sideA.length}, ${spec.sideB} ${entry.sideB.length}).`);
        const placed = new Set([...entry.sideA, ...entry.sideB].map(norm));
        const without = (ctx.sideRows || []).filter((r) => isBlank(r.side) && !placed.has(norm(r.name)));
        const names = [...new Set(without.map((r) => r.name))];
        if (names.length > 0) problem("warn", row, `${spec.name}: ${names.length} player${names.length === 1 ? " has" : "s have"} no Side, so ${names.length === 1 ? "isn't" : "aren't"} on either side (${names.slice(0, 4).join(", ")}${names.length > 4 ? ", ..." : ""}). They can be added later in Admin → Games.`);
      }
    }
    if (spec.format === "composite") entry.lines.push(`Teams of ${spec.teamSize}: ${spec.segments.map((s) => `holes ${s.fromHole}-${s.toHole} ${SEGMENT_FORMAT_OPTIONS[s.formatKey].label.split(" (")[0]}`).join(", ")}`);
    if (isSharedBallFormat(spec.format)) entry.lines.push(`Handicap allowance ${spec.scramblePcts.join("/")}% (lowest handicap first)`);
    if (isMatchFormat(spec.format)) entry.lines.push(`${HANDICAP_MODES[spec.matchMode]}, ${spec.pointsWin} for a win and ${spec.pointsHalf} for a half`);
    if (spec.countingLabel && (spec.format === "better_ball_2" || spec.format === "better_ball_4")) entry.lines.push(`${spec.countingLabel} at ${spec.handicapPct}% handicap`);
    games.push(entry);
  }
  return { games, problems };
}

/** The row Add Game would save for a planned game. */
export const insertRowFor = (entry) => gameInsertFromSpec(entry.spec);
