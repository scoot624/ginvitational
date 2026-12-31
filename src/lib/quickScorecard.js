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
