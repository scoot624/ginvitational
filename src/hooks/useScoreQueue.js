// Saving tapped scores, shared by the tournament and Quick Match. A score is written on the phone first and sent once its
// Undo has passed (UNDO_MS, the next tap, or leaving the page). What can't be sent stays on the phone and is tried again
// every 10 seconds and when the signal comes back.

import { useEffect, useRef, useState } from "react";
import { isDue, pendingKey, queueScores, releaseScores, unqueueScores } from "../features/scoring/pendingScores";
import { UNDO_MS } from "../lib/scoreEntry";

/**
 * read / write: this queue's place on the phone.
 * send(items) -> { failed: Set of pendingKey, error: string }. It must have refreshed what the screen shows before it
 * answers, because the sent items stop covering for the database's scores as soon as it does.
 */
export function useScoreQueue({ read, write, send }) {
  const [queue, setQueue] = useState(() => read());
  const [error, setError] = useState("");
  const [stuckCount, setStuckCount] = useState(0); // scores that should have gone up by now and haven't
  const busy = useRef(false);
  const again = useRef(false);
  const latest = useRef(send);
  useEffect(() => {
    latest.current = send;
  });

  function keep(list) {
    write(list); // the phone first, so nothing can be lost
    setQueue(list);
  }

  async function upload() {
    if (busy.current) {
      again.current = true; // something new was queued mid-upload: go round again
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        const items = read().filter((q) => isDue(q, Date.now()));
        if (items.length === 0) break;
        const { failed, error: problem } = await latest.current(items);
        const sent = new Map(items.filter((q) => !failed.has(pendingKey(q))).map((q) => [pendingKey(q), q.score]));
        // Keep what failed, plus anything queued while this upload was running.
        const remaining = read().filter((c) => !(sent.has(pendingKey(c)) && sent.get(pendingKey(c)) === c.score));
        keep(remaining);
        setError(problem);
        setStuckCount(problem ? remaining.filter((q) => isDue(q, Date.now())).length : 0);
      } while (again.current);
    } finally {
      busy.current = false;
    }
  }

  const hasQueue = queue.length > 0;
  useEffect(() => {
    if (!hasQueue) return;
    const retry = () => {
      // an upload that just hangs (one bar of signal) never fails, so also notice scores that are simply late
      setStuckCount(read().filter((q) => isDue(q, Date.now() - 5000)).length);
      upload();
    };
    const id = setInterval(retry, 10_000);
    window.addEventListener("online", upload);
    upload();
    return () => {
      clearInterval(id);
      window.removeEventListener("online", upload);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasQueue]);

  // A tapped score is sent once it can no longer be undone.
  useEffect(() => {
    const now = Date.now();
    const next = Math.min(...queue.filter((q) => !isDue(q, now)).map((q) => q.dueAt));
    if (!Number.isFinite(next)) return;
    const id = setTimeout(upload, next - now + 20);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue]);

  // Leaving the page (screen off, another app): don't wait, or the score would sit on a sleeping phone.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState !== "hidden" || read().length === 0) return;
      keep(releaseScores(read(), Date.now()));
      upload();
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** One tap. rows: [{ player_id, hole, round_id, score }]; scoreNow(row) is what is there now, or null. Returns what undo needs. */
  function save(rows, scoreNow) {
    const before = read();
    const keys = new Set(rows.map(pendingKey));
    const taken = {
      before: rows.map((r) => ({ ...r, score: scoreNow(r) ?? null })),
      queued: before.filter((q) => keys.has(pendingKey(q))),
    };
    keep(queueScores(before, rows, { now: Date.now(), holdMs: UNDO_MS }));
    upload(); // the score before this one can go now
    return taken;
  }

  function undo(taken) {
    keep(unqueueScores(read(), taken, Date.now()));
    upload();
  }

  /** Throws away what is waiting, except the items keepIf says yes to. */
  function discard(keepIf = () => false) {
    keep(read().filter(keepIf));
    setError("");
    setStuckCount(0);
  }

  return { queue, error, stuckCount, save, undo, upload, discard };
}
