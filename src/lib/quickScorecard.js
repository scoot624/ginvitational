// Adds up one player's Quick Match scores. Pure function.

/** scores: { "1": 4, ... } (gross). Returns { out, in, total, played, toPar }, counting only the holes with a score. */
export function quickTotals(scores, PARS) {
  const t = { out: 0, in: 0, total: 0, played: 0, toPar: 0 };
  for (let h = 1; h <= 18; h++) {
    const s = scores?.[String(h)];
    if (s == null) continue;
    t[h <= 9 ? "out" : "in"] += s;
    t.total += s;
    t.played++;
    t.toPar += s - PARS[h - 1];
  }
  return t;
}

/** The match's scores with this phone's unsent ones on top (a null in the queue clears one). Changes nothing it is given. */
export function withUnsent(scores, queue, matchId) {
  const out = { ...(scores || {}) };
  for (const q of queue) {
    if (q.round_id !== matchId) continue;
    const row = { ...(out[String(q.player_id)] || {}) };
    if (q.score == null) delete row[String(q.hole)];
    else row[String(q.hole)] = q.score;
    out[String(q.player_id)] = row;
  }
  return out;
}

/** Holes that hold up the bets: no result yet, though a later hole has one. order: the holes as played. */
export function holesHoldingUp(order, hasResult) {
  const last = order.findLastIndex(hasResult);
  return order.slice(0, Math.max(last, 0)).filter((h) => !hasResult(h));
}
