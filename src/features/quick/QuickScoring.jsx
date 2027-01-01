// Quick Match's score entry: the shared Enter Scores screen, one player's own ball at a time.

import { useState } from "react";
import { ScoreSheet } from "../scoring/ScoreSheet";
import { STROKE_INDEX, hole18Name, parsFor } from "../../lib/course";
import { hcpLabel } from "../../lib/golf";
import { playOrder } from "../../lib/nassau";
import { holesHoldingUp } from "../../lib/quickScorecard";
import { afterScore, makeUndo, openingEntry, scoredText } from "../../lib/scoreEntry";
import { SIDE_COLOR } from "../match/sideColor";
import { THEME } from "../../theme";

const warn = { marginTop: 10, padding: 10, borderRadius: 12, background: "rgba(153,75,62,0.12)", border: "1px solid rgba(153,75,62,0.4)", fontSize: 13 };

/** match: with this phone's unsent scores already in it. scoring: the queue (useScoreQueue). */
export function QuickScoring({ id, match, result, scoring, startOn }) {
  const players = [...result.sideA, ...result.sideB].map((p) => ({ id: p.index, name: p.name, handicap: p.handicap, color: SIDE_COLOR[match.players[p.index].side] }));
  const entries = players.map((p) => ({ key: String(p.id), players: [p] }));
  const order = playOrder(match.config?.startHole);
  const scoreOf = (pid, h) => match.scores?.[String(pid)]?.[String(h)] ?? null;

  // "No score" (picked up) is only a mark on this phone, so it isn't asked for again. The match just has no score there.
  const [noScore, setNoScore] = useState(() => new Set());
  const mark = (key, h) => `${key}|${h}`;
  const hasResult = (h) => result.holes[h - 1] != null;
  const rules = {
    entriesOn: () => entries,
    isAnswered: (e, h) => scoreOf(e.players[0].id, h) != null || noScore.has(mark(e.key, h)),
    isHoleDone: hasResult, // a side needs one score, so a partner who picked up doesn't call the round back
  };

  const [hole, setHole] = useState(startOn);
  const [entryKey, setEntryKey] = useState(() => openingEntry(startOn, rules));
  const [undo, setUndo] = useState(null);
  const entry = entries.find((e) => e.key === entryKey) ?? entries[0];
  const show = (h, key) => {
    setHole(h);
    setEntryKey(key);
  };

  const onScore = (e, score) => {
    const pid = e.players[0].id;
    const had = scoreOf(pid, hole);
    if (score != null && had === score) return; // already that score
    const corrected = rules.isAnswered(e, hole);
    const back = makeUndo(e, hole, scoreOf);
    const taken = had === score ? null : scoring.save([{ player_id: pid, hole, round_id: id, score }], () => had);
    const marked = score == null && !noScore.has(mark(e.key, hole)) ? mark(e.key, hole) : null;
    if (marked) setNoScore((s) => new Set(s).add(marked));
    setUndo((u) => ({ ...back, taken, marked, id: (u?.id ?? 0) + 1, text: scoredText(e, hole, score) }));
    const to = afterScore({ hole, entryKey: e.key, order, corrected }, rules);
    show(to.hole, to.entryKey);
  };
  const onUndo = () => {
    if (undo.taken) scoring.undo(undo.taken);
    if (undo.marked) setNoScore((s) => new Set([...s].filter((k) => k !== undo.marked)));
    show(undo.hole, undo.entryKey);
    setUndo(null);
  };

  // The result of this hole, or of the one just finished when this one is still open.
  const at = hasResult(hole) ? hole : order[order.indexOf(hole) - 1];
  const res = at ? result.holes[at - 1] : null;
  const waitingOn = holesHoldingUp(order, hasResult);

  return (
    <ScoreSheet
      players={players}
      order={order}
      pars={parsFor(match.config?.hole18)}
      strokeIndex={STROKE_INDEX}
      hole={hole}
      entry={entry}
      scoreOf={scoreOf}
      strokesOf={(pid, h) => result.strokes[h - 1][pid]}
      holeNote={hole === 18 ? hole18Name(match.config?.hole18) : ""}
      nameNote={match.config.handicapMode === "gross" ? "" : `(${hcpLabel(entry.players[0].handicap)})`}
      maxScore={20}
      allowNoScore
      undo={undo}
      done={order.every(hasResult)}
      onSelect={(h, pid) => show(h, pid != null ? String(pid) : openingEntry(h, rules))}
      onScore={onScore}
      onUndo={onUndo}
      onUndoGone={() => setUndo(null)}
    >
      {scoring.stuckCount > 0 ? (
        <div role="alert" style={warn}>
          <b>{scoring.stuckCount} score{scoring.stuckCount === 1 ? "" : "s"} saved on this phone</b>, waiting to upload. It keeps trying by itself.
          {scoring.error ? <div style={{ fontSize: 12, color: THEME.textMuted, marginTop: 4 }}>{scoring.error}</div> : null}
        </div>
      ) : null}
      {waitingOn.length > 0 ? (
        <div role="status" style={warn}>
          The bets stop at hole {waitingOn[0]}: each side needs a score there{waitingOn.length > 1 ? ` (also ${waitingOn.slice(1).join(", ")})` : ""}.
        </div>
      ) : null}
      {res ? (
        <div data-testid="hole-result" style={{ marginTop: 10, textAlign: "center", fontSize: 13, fontWeight: 700 }}>
          {res.result === "h" ? `Hole ${at} halved` : `${res.result === "a" ? result.nameA : result.nameB} wins hole ${at} (net ${res.a} v ${res.b})`}
        </div>
      ) : null}
    </ScoreSheet>
  );
}
