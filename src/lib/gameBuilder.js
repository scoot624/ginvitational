// How a game is put together before it is saved: its segments (a Multi-Format Round) and the row that goes into the games table.
// Admin → Add Game and the workbook's Games sheet both build games through here, so a game made either way is the same game.
// Pure functions, no React and no network. Tested in tests/workbookGames.test.mjs.

import { isMatchFormat, isSharedBallFormat, segmentOption } from "./gameConfig.js";
import { clampInt } from "./golf.js";

/**
 * A Multi-Format Round's segments as they are saved. `inputs` = [{ fromHole, toHole, formatKey, handicapPct, lowPct, highPct }],
 * `teamSize` = 2 or 4 (which segment types exist depends on it).
 */
export function buildSegments(inputs, teamSize) {
  return inputs.map((s) => {
    const opt = segmentOption(s.formatKey, teamSize);
    const from = Math.min(clampInt(s.fromHole, 1), clampInt(s.toHole, 1));
    const to = Math.max(clampInt(s.fromHole, 1), clampInt(s.toHole, 1));
    const holes = [];
    for (let h = from; h <= to; h++) holes.push(h);

    if (opt.kind === "shared") {
      return {
        holes,
        formatType: "shared",
        label: opt.label,
        handicapAllowance: { lowPct: clampInt(s.lowPct, 0), highPct: clampInt(s.highPct, 0) },
      };
    }
    return {
      holes,
      formatType: "individual",
      label: opt.label,
      countingRule: { scoresCounted: opt.scoresCounted, slots: opt.slots },
      handicapPct: clampInt(s.handicapPct, 100),
    };
  });
}

/**
 * The games row for a game described by `spec`, the same row Add Game saves:
 *   { name, format, handicapPct, sortOrder, counting: { scoresCounted, slots }, scramblePcts: [..], teamSize, segments: [inputs],
 *     matchMode, pointsWin, pointsHalf, sideA, sideB }
 * (only the parts that fit the format are read).
 */
export function gameInsertFromSpec(spec) {
  const base = {
    name: spec.name,
    format: spec.format,
    handicap_pct: clampInt(spec.handicapPct, 100),
    is_default: false,
    active: true,
    sort_order: spec.sortOrder,
  };
  if (isMatchFormat(spec.format)) {
    const config = { handicapMode: spec.matchMode, pointsWin: spec.pointsWin, pointsHalf: spec.pointsHalf };
    if (spec.format === "ryder_cup") {
      config.sideA = { name: spec.sideA };
      config.sideB = { name: spec.sideB };
    }
    return { ...base, config };
  }
  if (isSharedBallFormat(spec.format)) return { ...base, handicap_allowance: spec.scramblePcts }; // counting_rule keeps its DB default
  if (spec.format === "composite") return { ...base, segments: buildSegments(spec.segments, spec.teamSize) };
  return { ...base, counting_rule: spec.counting };
}
