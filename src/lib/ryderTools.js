// Ryder Cup helpers: matches made from a day's foursomes (each foursome is a match), and reading a pasted list of names
// for a side. Pure functions, no React and no network. Tested in tests/ryderTools.test.mjs.

import { clampInt } from "./golf.js";

const byHcp = (list) => [...list].sort((x, y) => clampInt(x.handicap, 0) - clampInt(y.handicap, 0));

/**
 * One match per foursome playing that day (session). `sideOf` is Map(playerId -> "a" | "b").
 *   four-ball / foursomes: the foursome needs exactly 2 players from each side: the pair from side A against the pair from side B
 *   singles: the foursome's players of each side are paired off in handicap order (one match per pair)
 * Players already in a match that day (`busy`) don't count, so what is left over is reported instead of double-booked.
 * Returns { defs: [{ label, a: [players], b: [players] }], skipped: [{ group, reason }] }.
 */
export function matchesFromFoursomes({ type, session, foursomes, foursomePlayers, players, sideOf, busy = new Set(), sideNames = ["Side A", "Side B"] }) {
  const playerById = new Map(players.map((p) => [p.id, p]));
  const today = foursomes
    .filter((f) => !f.round_id || f.round_id === session)
    .sort(
      (x, y) =>
        String(x.tee_time || "99").localeCompare(String(y.tee_time || "99")) ||
        String(x.group_name).localeCompare(String(y.group_name), undefined, { numeric: true })
    );
  const defs = [];
  const skipped = [];
  for (const f of today) {
    const here = foursomePlayers.filter((fp) => fp.foursome_id === f.id).map((fp) => playerById.get(fp.player_id)).filter(Boolean);
    if (here.length === 0) continue;
    const free = here.filter((p) => !busy.has(p.id));
    const a = byHcp(free.filter((p) => sideOf.get(p.id) === "a"));
    const b = byHcp(free.filter((p) => sideOf.get(p.id) === "b"));
    const count = `${a.length} ${sideNames[0]} and ${b.length} ${sideNames[1]}`;
    if (type === "singles") {
      const n = Math.min(a.length, b.length);
      for (let i = 0; i < n; i++) defs.push({ label: n > 1 ? `${f.group_name} ${i + 1}` : f.group_name, a: [a[i]], b: [b[i]] });
      if (n === 0 || a.length !== b.length) skipped.push({ group: f.group_name, reason: `${count} (singles need one from each side)` });
    } else if (a.length === 2 && b.length === 2) {
      defs.push({ label: f.group_name, a, b });
    } else {
      skipped.push({ group: f.group_name, reason: `${count} (a pairs match needs 2 and 2)` });
    }
  }
  return { defs, skipped };
}

const norm = (s) => String(s || "").toLowerCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();

/**
 * Reads a pasted list of names, one per line, against the players. A line can be "First Last", "Last, First", or just a
 * last name when only one player has it. Returns { matched: [players], unmatched: [{ line, reason }] }.
 */
export function matchNames(text, players) {
  const full = new Map();
  const reversed = new Map();
  const lastNames = new Map();
  for (const p of players) {
    const parts = norm(p.name).split(" ");
    full.set(norm(p.name), p);
    if (parts.length > 1) reversed.set(`${parts.slice(1).join(" ")} ${parts[0]}`, p);
    const last = parts.slice(1).join(" ") || parts[0];
    lastNames.set(last, [...(lastNames.get(last) || []), p]);
  }
  const matched = [];
  const unmatched = [];
  const seen = new Set();
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const n = norm(line);
    let p = full.get(n) || reversed.get(n);
    if (!p) {
      const cands = lastNames.get(n) || [];
      if (cands.length === 1) p = cands[0];
      else if (cands.length > 1) {
        unmatched.push({ line, reason: "more than one player has that last name" });
        continue;
      }
    }
    if (!p) {
      unmatched.push({ line, reason: "no player with that name" });
      continue;
    }
    if (seen.has(p.id)) continue; // listed twice
    seen.add(p.id);
    matched.push(p);
  }
  return { matched, unmatched };
}
