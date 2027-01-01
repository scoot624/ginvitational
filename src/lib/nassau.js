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

/** How presses start in a match: never, when a side taps Press, or by themselves when a side goes 2 down. */
export const QUICK_PRESS_MODES = {
  off: "Off",
  manual: "Manual",
  auto: "Auto",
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

/** The bets that can be given a dollar value. A press is worth half the front or back bet it came from. */
export const VALUE_KEYS = ["front", "back", "overall", "birdies"];

/** "" / "5" / "$10" -> whole dollars (blank is 0: no value), or null when it isn't a whole amount from 0 to 9999. */
export function parseValue(raw) {
  const t = String(raw ?? "").trim().replace(/^\$/, "");
  if (t === "") return 0;
  return /^\d{1,4}$/.test(t) ? parseInt(t, 10) : null;
}

/**
 * match: { config: { perSide, handicapMode, startHole, presses: "off" | "manual" | "auto", birdies: true | false,
 *         pressOverall: false (the Overall bet can't be pressed), birdieEach: true (every birdie pays, instead of one bet for the most);
 *         pressHalf: true (every press, a press of a press too, is worth half the bet it came from; without it, the same),
 *         these are set on new matches and missing on ones started before, which keep the rules they began with,
 *         hole18: "lower" | "upper" (which green 18 is played to; the caller picks PARS to match),
 *         values: { front, back, overall, birdies } as typed (blank = no value) }, players: [{ name, handicap, side: "a" | "b" }],
 *          presses: [{ id, of, from, by }] (the ones tapped in by hand, in manual or auto; auto-presses are worked out here) }
 *   a player is addressed by its position in `players`
 * ctx:   { scores: { "0": { "1": 4, ... }, ... }  (player position -> hole -> gross), STROKE_INDEX, PARS (for the birdie bet) }
 *
 * Returns {
 *   sideA / sideB: [{ index, name, handicap }], nameA, nameB,
 *   strokes: [18 arrays, one per hole, the handicap strokes each player gets there, by player position],
 *   holes: [18 entries: null (not scored yet) or { hole, a, b, result: "a" | "b" | "h" } (the nets and who won it)],
 *   bets: the three bets, each followed by the presses made from it (a press is a bet from one hole to the end of its parent):
 *         [{ id, key, label, order, depth, isPress, from, by, auto, holes: [{ hole, result }], played, remaining, length, diff, leader,
 *            status, decided, text, winner, canPress: { id, of, from, by } | null (the side behind may press from here; in auto only into a bet's last hole),
 *            removable (a manual press nothing has been played in) }],
 *         where a press's id is its parent's id + "@" + the hole it starts on ("front@5", "front@5@8"),
 *   birdies: null unless config.birdies, else { a, b, leader, status, text, made: [{ index, name, side, holes }] },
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

  // One bet's state from the holes it covers. `def.order` is its holes in play order.
  const pressMode = cfg.presses === "manual" || cfg.presses === "auto" ? cfg.presses : "off";
  const evalBet = (def) => {
    const order = def.order;
    const length = order.length;
    const seen = []; // { hole, result } in play order, up to where scoring stops
    let diff = 0;
    let decidedAt = null;
    let spawn = null; // auto-press: the first time a side goes 2 down with a hole still to play
    for (let i = 0; i < order.length; i++) {
      const h = order[i];
      const r = holes[h - 1];
      if (!r) break;
      diff += r.result === "a" ? 1 : r.result === "b" ? -1 : 0;
      seen.push({ hole: h, result: r.result });
      if (pressMode === "auto" && spawn == null && Math.abs(diff) === 2 && i + 1 < order.length) spawn = { from: order[i + 1], by: diff > 0 ? "b" : "a" };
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

    const bet = {
      id: def.id,
      key: def.key,
      rootKey: def.rootKey,
      label: def.label,
      order,
      depth: def.depth,
      isPress: def.depth > 0,
      from: def.from ?? null,
      by: def.by ?? null,
      auto: !!def.auto,
      holes: seen,
      played,
      remaining,
      length,
      diff,
      leader,
      status,
      decided: decidedAt != null,
      text,
      winner: status === "final" ? leader : null,
      canPress: null,
      removable: false,
    };
    return { bet, spawn, decidedAt };
  };

  // Presses typed in by hand (saved with the match): [{ id, of, from, by }]
  const stored = (Array.isArray(match.presses) ? match.presses : []).filter(
    (p) => p && typeof p.id === "string" && typeof p.of === "string" && Number.isInteger(p.from) && (p.by === "a" || p.by === "b")
  );
  const bets = [];
  const visit = (def) => {
    const { bet, spawn } = evalBet(def);
    const pressable = def.rootKey !== "overall" || cfg.pressOverall !== false;
    bets.push(bet);
    const kids = [];
    const mkKid = (id, from, by, auto) => {
      const at = def.order.indexOf(from);
      if (at < 0 || kids.some((k) => k.id === id)) return;
      kids.push({
        id,
        key: "press",
        rootKey: def.rootKey,
        label: `${def.rootLabel} press${def.depth + 1 > 1 ? ` ${def.depth + 1}` : ""} from hole ${from}`,
        rootLabel: def.rootLabel,
        order: def.order.slice(at),
        depth: def.depth + 1,
        from,
        by,
        auto,
      });
    };
    for (const p of stored.filter((x) => pressable && x.of === def.id).sort((x, y) => def.order.indexOf(x.from) - def.order.indexOf(y.from))) mkKid(p.id, p.from, p.by, false);
    if (spawn && pressable) mkKid(`${def.id}@${spawn.from}`, spawn.from, spawn.by, true);

    // Manual: the side behind may press at any point. Auto: only going into the last hole of a bet (the 9th or 18th),
    // where being 1 down would otherwise never press.
    const mayPress = pressable && (pressMode === "manual" || (pressMode === "auto" && bet.played === bet.length - 1));
    if (mayPress && bet.leader && !bet.decided && bet.played < bet.length) {
      const from = def.order[bet.played];
      const id = `${def.id}@${from}`;
      if (!kids.some((k) => k.id === id) && !stored.some((p) => p.id === id)) bet.canPress = { id, of: def.id, from, by: bet.leader === "a" ? "b" : "a" };
    }
    if (pressMode !== "off" && bet.isPress && !bet.auto && bet.played === 0 && kids.length === 0) bet.removable = true;
    kids.forEach(visit);
  };
  for (const { key, label } of BETS) visit({ id: key, key, rootKey: key, label, rootLabel: label, order: betHoles(key, startHole), depth: 0 });

  const nextHole = playOrder(startHole).find((h) => !holes[h - 1]) ?? null;
  const birdies = cfg.birdies ? countBirdies() : null;

  const all = birdies ? [...bets, birdies] : bets;
  const scored = birdies && !birdies.each ? all : bets; // a single birdie bet counts in the tally like any other; paid per birdie it is only money
  const tally = { a: 0, b: 0, square: 0, final: scored.every((b) => b.status === "final") };
  for (const b of scored) {
    if (b.status === "not_started") continue;
    if (b.leader === "a") tally.a++;
    else if (b.leader === "b") tally.b++;
    else tally.square++;
  }

  // Money: only when some bet was given a value. Positive = side A is up. "now" counts every bet as if it ended here;
  // "settled" counts only the bets that are over. In four-ball the amount is what EACH player wins or loses.
  const values = cfg.values || {};
  const worth = (key) => (Number.isInteger(values[key]) && values[key] > 0 ? values[key] : 0);
  const pressWorth = (key) => (cfg.pressHalf === true ? worth(key) / 2 : worth(key));
  for (const b of bets) {
    b.value = b.isPress ? pressWorth(b.rootKey) : worth(b.rootKey);
    b.pressValue = pressWorth(b.rootKey); // what a press from this bet would be worth
  }
  if (birdies) birdies.value = worth("birdies");
  let money = null;
  if (all.some((b) => b.value > 0)) {
    const pays = (b) => (b.each ? (b.a - b.b) * b.value : b.leader === "a" ? b.value : b.leader === "b" ? -b.value : 0);
    const sum = (list) => list.reduce((n, b) => n + pays(b), 0);
    money = { now: sum(all), settled: sum(all.filter((b) => b.status === "final")), final: all.every((b) => b.status === "final") };
  }

  const pressCount = bets.filter((b) => b.isPress && b.status !== "not_started").length;

  return { sideA, sideB, nameA, nameB, strokes, holes, bets, tally, nextHole, pressMode, pressCount, birdies, money };

  // The birdie bet: which side makes more GROSS birdies (or better) over the round. Handicap strokes don't come into it, an
  // eagle counts as one, and in four-ball every player's birdie counts. It is settled when all 18 holes are in.
  // With birdieEach every birdie pays its value, so the two sides net out (3 birdies to 1 at $2 is $4).
  function countBirdies() {
    const made = players.map((p) => {
      const mine = scores[String(p.index)] || {};
      const on = playOrder(startHole).filter((h) => mine[String(h)] != null && mine[String(h)] <= ctx.PARS[h - 1] - 1);
      return { index: p.index, name: shortName(p.name), side: p.side, holes: on };
    });
    const total = (side) => made.filter((m) => m.side === side).reduce((n, m) => n + m.holes.length, 0);
    const a = total("a");
    const b = total("b");
    const leader = a > b ? "a" : b > a ? "b" : null;
    const started = players.some((p) => Object.keys(scores[String(p.index)] || {}).length > 0);
    const status = !started ? "not_started" : nextHole == null ? "final" : "in_progress";
    const score = `${Math.max(a, b)}–${Math.min(a, b)}`;
    const each = cfg.birdieEach === true;
    let text;
    if (status === "not_started") text = "Not started";
    else if (each && (a || b)) text = `${nameA} ${a} – ${b} ${nameB}`;
    else if (each) text = status === "final" ? "No birdies" : "No birdies yet";
    else if (leader) text = `${leader === "a" ? nameA : nameB} ${status === "final" ? "wins" : "leads"} ${score}`;
    else if (status === "final") text = a === 0 ? "Halved, no birdies" : `Halved ${score}`;
    else text = a === 0 ? "No birdies yet" : `Tied ${score}`;
    return { a, b, each, leader, status, text, made: made.filter((m) => m.holes.length > 0) };
  }
}

/** 5 -> "$5", 2.5 -> "$2.50". */
export const dollars = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** Who is up, or who owes whom: "" when no bet was given a value. */
export function moneySummary(result) {
  const { money, nameA, nameB, sideA } = result;
  if (!money) return "";
  const each = sideA.length > 1 ? " each" : "";
  const amount = dollars(Math.abs(money.now));
  if (money.final) {
    if (money.now === 0) return "All even: nobody pays";
    return money.now > 0 ? `${nameB} owes ${nameA} ${amount}${each}` : `${nameA} owes ${nameB} ${amount}${each}`;
  }
  if (money.now === 0) return "Money is even right now";
  return `${money.now > 0 ? nameA : nameB} up ${amount}${each} right now`;
}

/** One line that says who is ahead on bets: "Scott J. leads 3–0 in bets". */
export function nassauSummary(result) {
  const { tally, nameA, nameB, bets } = result;
  if (bets.every((b) => b.status === "not_started") && (!result.birdies?.leader || result.birdies.each)) return "Bets not started";
  if (tally.a === tally.b) {
    if (tally.final) return `Bets finish tied ${tally.a}–${tally.b}`;
    return tally.a === 0 ? "Bets all square" : `Bets tied ${tally.a}–${tally.b}`;
  }
  const name = tally.a > tally.b ? nameA : nameB;
  return `${name} ${tally.final ? "wins" : "leads"} ${Math.max(tally.a, tally.b)}–${Math.min(tally.a, tally.b)} in bets`;
}

/**
 * Checks the new-match form and turns it into what gets saved.
 * form: { perSide: 1 | 2, rows: [{ name, hcp }] (side A first), handicapMode, startHole, presses: "off" | "manual" | "auto",
 *         hole18: "lower" (unless "upper") }
 * Returns { error, field } (field = the player's position to put the cursor in) or { config, players, title }.
 */
export function buildNewMatch({ perSide, rows, handicapMode, startHole, presses, birdies, values, hole18 }) {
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
  const worth = {};
  for (const key of VALUE_KEYS) {
    if (key === "birdies" && birdies !== true) continue;
    const v = parseValue(values?.[key]);
    if (v == null) return { error: "A bet value must be a whole dollar amount, like 5 (or leave it blank).", field: -1 };
    if (v > 0) worth[key] = v;
  }
  const names = (side) => players.filter((p) => p.side === side).map((p) => shortName(p.name)).join(" / ");
  return {
    config: { format: "nassau", perSide: per, handicapMode: mode, startHole: clampInt(startHole, 1) === 10 ? 10 : 1, presses: presses === "manual" || presses === "auto" ? presses : "off", pressOverall: false, pressHalf: true, hole18: hole18 === "upper" ? "upper" : "lower", ...(birdies === true ? { birdies: true, birdieEach: true } : {}), ...(Object.keys(worth).length ? { values: worth } : {}) },
    players,
    title: `${names("a")} v ${names("b")}`,
  };
}
