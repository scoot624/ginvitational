// Nassau engine for Quick Match: three bets in one round (front nine, back nine, overall 18), each a match.
// Pure functions: no network, no React. Takes the raw gross scores typed in and works out every bet's state.
//
// A quick match has two sides of one player (singles) or two players (four-ball: everyone plays their own ball and
// the better net score on a side counts). Handicaps are "strokes off the lowest" or none (gross); strokes fall by the
// course's stroke index, the same way match play in the tournament does it.

import { matchStrokesOnHole } from "./matchPlay.js";
import { shortName } from "./broadcastEngine.js";
import { clampInt } from "./golf.js";

export const BETS = [
  { key: "front", label: "Front 9" },
  { key: "back", label: "Back 9" },
  { key: "overall", label: "Overall" },
];

export const QUICK_HANDICAP_MODES = {
  off_lowest: "Use handicaps",
  gross: "No handicaps",
};

const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** The holes a match is played in, in order. Starting on 10 plays the back nine first. */
export function playOrder(startHole) {
  return clampInt(startHole, 1) === 10 ? [...seq(10, 18), ...seq(1, 9)] : seq(1, 18);
}

/** The holes a bet covers, in the order they are played. */
export function betHoles(key, startHole) {
  if (key === "front") return seq(1, 9);
  if (key === "back") return seq(10, 18);
  return playOrder(startHole);
}

const sideName = (players) => players.map((p) => shortName(p.name)).join(" / ") || "—";

/** Turns "4" / "+2" / "-1" / 8 into a whole handicap number (a leading + is a plus handicap, stored negative), or null. */
export function parseHandicap(raw) {
  if (typeof raw === "number") return Number.isInteger(raw) && raw >= -10 && raw <= 54 ? raw : null;
  const t = String(raw ?? "").trim().replace(/\s+/g, "");
  if (!/^[+-]?\d{1,2}$/.test(t)) return null;
  const n = parseInt(t, 10);
  const v = t.startsWith("+") ? -Math.abs(n) : n;
  return v >= -10 && v <= 54 ? v : null;
}

/**
 * match: { config: { perSide, handicapMode, startHole }, players: [{ name, handicap, side: "a" | "b" }] }
 *   a player is addressed by its position in `players`
 * ctx:   { scores: { "0": { "1": 4, ... }, ... }  (player position -> hole -> gross), STROKE_INDEX }
 *
 * Returns {
 *   sideA / sideB: [{ index, name, handicap }], nameA, nameB,
 *   strokes: [18 arrays, one per hole, the handicap strokes each player gets there, by player position],
 *   holes: [18 entries: null (not scored yet) or { hole, a, b, result: "a" | "b" | "h" } (the nets and who won it)],
 *   bets: [{ key, label, holes: [{ hole, result }], played, remaining, length, diff, leader, status, decided, text, winner }],
 *   tally: { a, b, square, final }   (bets currently led or won by each side; "square" = all square or halved)
 *   nextHole: the first hole in play order with no result yet, or null when all 18 are in
 * }
 */
export function computeNassau(match, ctx) {
  const cfg = match.config || {};
  const startHole = clampInt(cfg.startHole, 1) === 10 ? 10 : 1;
  const handicapMode = cfg.handicapMode === "gross" ? "gross" : "off_lowest";
  const scores = ctx.scores || {};
  const players = match.players.map((p, index) => ({ index, name: p.name, handicap: clampInt(p.handicap, 0), side: p.side }));
  const sideA = players.filter((p) => p.side === "a");
  const sideB = players.filter((p) => p.side === "b");
  const nameA = sideName(sideA);
  const nameB = sideName(sideB);

  // The shared match-play code works on { id, name, handicap } players; the id is the position.
  const eng = {
    match_type: sideA.length > 1 || sideB.length > 1 ? "fourball" : "singles",
    sideA: sideA.map((p) => ({ id: String(p.index), name: p.name, handicap: p.handicap })),
    sideB: sideB.map((p) => ({ id: String(p.index), name: p.name, handicap: p.handicap })),
  };
  const hctx = { STROKE_INDEX: ctx.STROKE_INDEX, handicapMode, handicapPct: 100, fieldOffset: 0 };

  const strokes = [];
  const holes = [];
  for (let h = 1; h <= 18; h++) {
    const st = matchStrokesOnHole(eng, hctx, h);
    const perPlayer = new Array(players.length).fill(0);
    sideA.forEach((p, i) => (perPlayer[p.index] = st.a[i]));
    sideB.forEach((p, i) => (perPlayer[p.index] = st.b[i]));
    strokes.push(perPlayer);

    const best = (side) => {
      const nets = [];
      for (const p of side) {
        const g = (scores[String(p.index)] || {})[String(h)];
        if (g != null) nets.push(g - perPlayer[p.index]);
      }
      return nets.length ? Math.min(...nets) : null;
    };
    const a = best(sideA);
    const b = best(sideB);
    holes.push(a == null || b == null ? null : { hole: h, a, b, result: a < b ? "a" : a > b ? "b" : "h" });
  }

  const bets = BETS.map(({ key, label }) => {
    const order = betHoles(key, startHole);
    const length = order.length;
    const seen = []; // { hole, result } in play order, up to where scoring stops
    let diff = 0;
    let decidedAt = null;
    for (const h of order) {
      const r = holes[h - 1];
      if (!r) break;
      diff += r.result === "a" ? 1 : r.result === "b" ? -1 : 0;
      seen.push({ hole: h, result: r.result });
      if (Math.abs(diff) > length - seen.length) {
        decidedAt = seen.length;
        break;
      }
    }
    const played = seen.length;
    const remaining = length - played;
    const leader = diff > 0 ? "a" : diff < 0 ? "b" : null;
    const leaderName = leader === "a" ? nameA : leader === "b" ? nameB : "";
    const up = Math.abs(diff);

    let status = "in_progress";
    if (played === 0) status = "not_started";
    else if (decidedAt != null || remaining === 0) status = "final";

    let text;
    if (status === "not_started") text = "Not started";
    else if (status === "final") {
      if (diff === 0) text = "Halved";
      else if (decidedAt != null && remaining > 0) text = `${leaderName} wins ${up}&${remaining}`;
      else text = `${leaderName} wins ${up} UP`;
    } else if (diff === 0) text = `All square thru ${played}`;
    else text = `${leaderName} ${up} UP thru ${played}${up === remaining ? " (dormie)" : ""}`;

    return { key, label, holes: seen, played, remaining, length, diff, leader, status, decided: decidedAt != null, text, winner: status === "final" ? leader : null };
  });

  const tally = { a: 0, b: 0, square: 0, final: bets.every((b) => b.status === "final") };
  for (const b of bets) {
    if (b.status === "not_started") continue;
    if (b.leader === "a") tally.a++;
    else if (b.leader === "b") tally.b++;
    else tally.square++;
  }

  const nextHole = playOrder(startHole).find((h) => !holes[h - 1]) ?? null;

  return { sideA, sideB, nameA, nameB, strokes, holes, bets, tally, nextHole };
}

/** One line for the whole Nassau: "Scott J. 2 – 1 Dan R." with a "final" or "so far" label, or "Not started". */
export function nassauSummary(result) {
  const { tally, nameA, nameB, bets } = result;
  if (bets.every((b) => b.status === "not_started")) return "Not started";
  if (tally.final) {
    if (tally.a === tally.b) return `Nassau tied ${tally.a}–${tally.b}`;
    const aWon = tally.a > tally.b;
    return `${aWon ? nameA : nameB} wins the Nassau ${Math.max(tally.a, tally.b)}–${Math.min(tally.a, tally.b)}`;
  }
  return `${nameA} ${tally.a} – ${tally.b} ${nameB}`;
}

/**
 * Checks the new-match form and turns it into what gets saved.
 * form: { perSide: 1 | 2, rows: [{ name, hcp }] (side A first), handicapMode, startHole }
 * Returns { error, field } (field = the player's position to put the cursor in) or { config, players, title }.
 */
export function buildNewMatch({ perSide, rows, handicapMode, startHole }) {
  const per = perSide === 2 ? 2 : 1;
  const mode = handicapMode === "gross" ? "gross" : "off_lowest";
  const players = [];
  for (let i = 0; i < per * 2; i++) {
    const name = String(rows?.[i]?.name ?? "").trim().replace(/\s+/g, " ");
    if (!name) return { error: `Add a name for player ${i + 1}.`, field: i };
    if (name.length > 30) return { error: `"${name.slice(0, 12)}…" is too long (30 letters at most).`, field: i };
    let handicap = parseHandicap(rows?.[i]?.hcp);
    if (handicap == null) {
      if (mode !== "gross") return { error: `What is ${name}'s handicap? A whole number from -10 to 54 (type + first for a plus handicap), or choose "No handicaps".`, field: i };
      handicap = 0;
    }
    players.push({ name, handicap, side: i < per ? "a" : "b" });
  }
  const seen = new Set();
  for (const p of players) {
    const k = p.name.toLowerCase();
    if (seen.has(k)) return { error: `Two players are both called "${p.name}". Give them different names (add an initial).`, field: players.indexOf(p) };
    seen.add(k);
  }
  const names = (side) => players.filter((p) => p.side === side).map((p) => shortName(p.name)).join(" / ");
  return {
    config: { format: "nassau", perSide: per, handicapMode: mode, startHole: clampInt(startHole, 1) === 10 ? 10 : 1 },
    players,
    title: `${names("a")} v ${names("b")}`,
  };
}
