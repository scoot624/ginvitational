// Sends Quick Match scores waiting on this phone. In the queue, round_id is the match's id and player_id is the player's
// position in the match (0 to 3).

import { saveQuickHole } from "./quickApi";
import { pendingKey, readQuickPending, releaseScores, writeQuickPending } from "../scoring/pendingScores";

/** Sends the items, one request per match and hole. onSaved(matchId, scores) gets the match's scores after each one. */
export async function sendQuickScores(items, onSaved = () => {}) {
  const failed = new Set();
  let error = "";
  const holes = new Map();
  for (const it of items) {
    const k = `${it.round_id}|${it.hole}`;
    holes.set(k, [...(holes.get(k) || []), it]);
  }
  for (const group of holes.values()) {
    const { round_id, hole } = group[0];
    try {
      onSaved(round_id, await saveQuickHole(round_id, hole, Object.fromEntries(group.map((it) => [it.player_id, it.score]))));
    } catch (e) {
      if (/match not found/i.test(e.message)) continue; // deleted or expired: there is nowhere to send it, so let it go
      for (const it of group) failed.add(pendingKey(it));
      error = e.message;
    }
  }
  return { failed, error };
}

/** For the pages that aren't Quick Match: sends anything left over from a match that was closed too soon. */
export async function flushQuickScores() {
  const items = releaseScores(readQuickPending(), Date.now());
  if (items.length === 0) return;
  const { failed } = await sendQuickScores(items);
  writeQuickPending(items.filter((q) => failed.has(pendingKey(q))));
}
