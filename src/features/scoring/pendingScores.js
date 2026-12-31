// Scores waiting to upload. Entered scores are written here first, then sent, so a dropped signal never loses them.

/**
 * Scores waiting to upload. Entered scores are written here FIRST, then sent,
 * so a dropped signal (or a reload) mid-round never loses them: they stay on
 * the phone and go up the moment the connection is back.
 */
const PENDING_SCORES_KEY = "ginv_pending_scores_v1";

let pendingScoresFallback = [];

export const pendingKey = (s) => `${s.player_id}|${s.hole}|${s.round_id}`;

export function readPendingScores() {
  try {
    const v = JSON.parse(localStorage.getItem(PENDING_SCORES_KEY) || "[]");
    return Array.isArray(v) ? v : pendingScoresFallback;
  } catch {
    return pendingScoresFallback;
  }
}

export function writePendingScores(list) {
  pendingScoresFallback = list; // blocked storage: still held until the page reloads
  try {
    if (list.length) localStorage.setItem(PENDING_SCORES_KEY, JSON.stringify(list));
    else localStorage.removeItem(PENDING_SCORES_KEY);
  } catch {
    /* private window / blocked storage */
  }
}

// ---------------------------------------------------------------- what is in the queue (pure; tested in tests/pendingScores.test.mjs)
// Each item is { player_id, hole, round_id, score, dueAt }. A null score means "remove it". `dueAt` is when it may be sent:
// a tapped score waits on the phone while it can be undone, so a mis-tap never reaches the Leaderboard or the Broadcast.
// (Items queued by an older version of the app have no dueAt and are simply due.)

export const isDue = (item, now) => !(item.dueAt > now);

/** Lets everything still waiting for its Undo go now. */
export function releaseScores(queue, now) {
  return queue.map((q) => (isDue(q, now) ? q : { ...q, dueAt: now }));
}

/** Adds newly tapped scores, held for holdMs. They replace the same player and hole; anything held before them is released. */
export function queueScores(queue, entries, { now, holdMs }) {
  const keys = new Set(entries.map(pendingKey));
  return [...releaseScores(queue, now).filter((q) => !keys.has(pendingKey(q))), ...entries.map((e) => ({ ...e, dueAt: now + holdMs }))];
}

/**
 * Takes back the last tap. `before` is each score as it was: [{ player_id, hole, round_id, score | null }], and `queued` is
 * the queue's items for them at that time. A score that hasn't left the phone is just dropped; one that has (or is on its
 * way) is put back in the database, or removed from it when there was none.
 */
export function unqueueScores(queue, { before, queued = [] }, now) {
  let next = queue;
  for (const b of before) {
    const k = pendingKey(b);
    const cur = next.find((q) => pendingKey(q) === k);
    const earlier = queued.find((q) => pendingKey(q) === k);
    next = next.filter((q) => pendingKey(q) !== k);
    if (cur && !isDue(cur, now)) {
      if (earlier) next = [...next, { ...earlier, dueAt: now }];
    } else next = [...next, { ...b, dueAt: now }];
  }
  return next;
}
