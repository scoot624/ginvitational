// The rules of the Enter Scores screen, shared by the tournament and Quick Match: which score buttons a hole has, who is
// scored next, and what Undo puts back. Pure functions: no network, no React, and no scoring math (nets, bets and boards
// are worked out elsewhere from the same gross scores as before). Tested in tests/scoreEntry.test.mjs.
//
// An "entry" is one score to type: { key, players: [{ id, name }] }. It is one player, or a team sharing one ball.
// Which entries a hole has can change from hole to hole (a multi-format round), so they are always asked for per hole.

/** How long the last score can be undone. It stays on the phone until then (or until the next tap). */
export const UNDO_MS = 8000;

const BUTTONS = [
  { key: "eagle", label: "Eagle", toPar: -2 },
  { key: "birdie", label: "Birdie", toPar: -1 },
  { key: "par", label: "Par", toPar: 0 },
  { key: "bogey", label: "Bogey", toPar: 1 },
  { key: "double", label: "Double Bogey", toPar: 2 },
  { key: "triple", label: "Triple Bogey", toPar: 3 },
  { key: "quadruple", label: "Quadruple Bogey", toPar: 4 },
];

/** How a score is drawn: "double-circle" (eagle or better), "circle", "none" (par), "square" or "double-square". */
export function scoreMark(score, par) {
  const d = score - par;
  if (d <= -2) return "double-circle";
  if (d === -1) return "circle";
  if (d === 0) return "none";
  return d === 1 ? "square" : "double-square";
}

/** The score buttons for a hole, in order: [{ key, label, score, mark }]. "Other" is not one of them. */
export function scoreButtons(par) {
  return BUTTONS.map((b) => ({ key: b.key, label: b.label, score: par + b.toPar, mark: scoreMark(par + b.toPar, par) })).filter((b) => b.score >= 1);
}

/** What "Other" offers: every score from 1 to max that doesn't have its own button. */
export function otherScores(par, max) {
  const shown = new Set(scoreButtons(par).map((b) => b.score));
  return Array.from({ length: max }, (_, k) => k + 1).filter((n) => !shown.has(n));
}

/** Two-letter tags for the scorecard's rows ("Scott Jones" -> "SJ"), made different from each other when two would match. */
export function shortInitials(names) {
  const words = names.map((n) => String(n || "").trim().split(/\s+/).filter(Boolean));
  const tag = (w, first) => (w.length === 0 ? "?" : (w[0].slice(0, first) + (w.length > 1 ? w[w.length - 1][0].toUpperCase() : "")).replace(/^./, (c) => c.toUpperCase()));
  const count = (list, t) => list.filter((x) => x === t).length;
  const short = words.map((w) => tag(w, w.length > 1 ? 1 : 2));
  const longer = words.map((w, k) => (count(short, short[k]) > 1 ? tag(w, w.length > 1 ? 2 : 3) : short[k]));
  return longer.map((t, k) => (count(longer, t) > 1 ? `${short[k]}${longer.slice(0, k + 1).filter((x) => x === t).length}` : t));
}

/** All 18 holes in the order a group plays them, from any starting hole (a shotgun start wraps from 18 to 1). */
export function holeOrder(startHole) {
  const s = Number.isInteger(startHole) && startHole >= 1 && startHole <= 18 ? startHole : 1;
  return Array.from({ length: 18 }, (_, i) => ((s - 1 + i) % 18) + 1);
}

/** The hole a swipe or an arrow goes to ("next" | "prev"), or null at either end of the round. */
export function stepHole(order, hole, dir) {
  const at = order.indexOf(hole);
  if (at < 0) return null;
  return order[at + (dir === "next" ? 1 : -1)] ?? null;
}

/** Who to show when a hole opens: the first entry still to answer, or the first one when they are all in. */
export function openingEntry(hole, { entriesOn, isAnswered }) {
  const entries = entriesOn(hole);
  return (entries.find((e) => !isAnswered(e, hole)) ?? entries[0])?.key ?? null;
}

/**
 * Where the screen goes after `entryKey` is scored on `hole`.
 *   order        the holes in playing order (holeOrder)
 *   entriesOn    (hole) => that hole's entries
 *   isAnswered   (entry, hole) => it has a score, or was marked "no score" on this phone
 *   isHoleDone   (hole) => nothing more is needed there (default: every entry is answered)
 *   corrected    the entry already had an answer, so this was a fix: stay put
 * The entry just scored counts as answered even if the saved scores haven't caught up yet.
 * Returns { hole, entryKey, done }: done is true when the round has nothing left to enter.
 */
export function afterScore({ hole, entryKey, order, corrected = false }, { entriesOn, isAnswered, isHoleDone }) {
  const entries = entriesOn(hole);
  const at = entries.findIndex((e) => e.key === entryKey);
  const waiting = [...entries.slice(at + 1), ...entries.slice(0, Math.max(at, 0))].find((e) => !isAnswered(e, hole));
  const holeDone = isHoleDone ?? ((h) => entriesOn(h).every((e) => isAnswered(e, h)));
  const i = order.indexOf(hole);
  const others = [...order.slice(i + 1), ...order.slice(0, Math.max(i, 0))]; // what is ahead first, then anything skipped earlier
  const nextHole = others.find((h) => !holeDone(h)) ?? null;
  const done = !waiting && nextHole == null;

  if (corrected || done) return { hole, entryKey, done };
  if (waiting) return { hole, entryKey: waiting.key, done };
  return { hole: nextHole, entryKey: openingEntry(nextHole, { entriesOn, isAnswered }), done };
}

/**
 * What Undo needs, taken BEFORE the new score is saved. scoreOf(playerId, hole) is the score there now, or null.
 * Returns { hole, entryKey, restore: { playerId: score | null } }: null means there was no score, so it is removed again.
 * A shared ball remembers each partner's own earlier score.
 */
export function makeUndo(entry, hole, scoreOf) {
  return {
    hole,
    entryKey: entry.key,
    restore: Object.fromEntries(entry.players.map((p) => [p.id, scoreOf(p.id, hole) ?? null])),
  };
}

/** The Undo message: "Scott Jones: 4 on hole 7". A null score reads "no score". */
export function scoredText(entry, hole, score) {
  return `${entry.players.map((p) => p.name).join(" / ")}: ${score ?? "no score"} on hole ${hole}`;
}
