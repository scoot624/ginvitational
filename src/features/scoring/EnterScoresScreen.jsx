import { useState } from "react";
import { ScoreSheet } from "./ScoreSheet";
import { DrinkControls } from "../drinks/DrinkControls";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { STROKE_INDEX, hole18Name } from "../../lib/course";
import { clampInt, hcpLabel } from "../../lib/golf";
import { afterScore, holeOrder, makeUndo, openingEntry, scoredText } from "../../lib/scoreEntry";
import { strokesForEntry } from "../../lib/strokes";
import { THEME, styles } from "../../theme";

// Enter Scores, step 2: tap each player's score. A tap saves by itself (saveScores in App.jsx) and moves on.

export function EnterScoresScreen({ activeFoursome, setActiveFoursome, setActivePlayers, setEntryCode, setTab, hole, setHole, holeEntryGroups, activePlayers, scoreOf, saveScores, undoScores }) {
  const {
    appSettings,
    rounds,
    drinking,
    games,
    gameTeams,
    gameTeamMembers,
    playersById,
    matches,
    matchPlayers,
    fieldOffset,
    pars,
  } = useEventDataContext();
  // everything the stroke marker needs to follow the same handicap rules the Leaderboard uses
  const strokeEnv = { games, gameTeams, gameTeamMembers, playersById, matches, matchPlayers, fieldOffset, STROKE_INDEX, roundId: activeFoursome.round_id };

  // Who is scored on each hole (a player, or a team sharing one ball), and the strokes they get there.
  const order = holeOrder(clampInt(activeFoursome.starting_hole, 1));
  const byHole = pars.map((_, i) => holeEntryGroups(i + 1, activePlayers).map((g) => ({ ...g, strokes: strokesForEntry(g, i + 1, strokeEnv).strokes })));
  const entriesOn = (h) => byHole[h - 1];
  const entryWith = (id, h) => entriesOn(h).find((e) => e.players.some((p) => p.id === id));
  const rules = { entriesOn, isAnswered: (e, h) => e.players.every((p) => scoreOf(p.id, h) != null) };

  // Kept as state, so a score arriving from another phone can't switch the player under someone's finger.
  const [entryKey, setEntryKey] = useState(() => openingEntry(hole, rules));
  const entry = entriesOn(hole).find((e) => e.key === entryKey) ?? entriesOn(hole).find((e) => e.key === openingEntry(hole, rules)) ?? null;
  const [undo, setUndo] = useState(null);
  const done = order.every((h) => entriesOn(h).every((e) => rules.isAnswered(e, h)));

  const show = (h, key) => {
    setHole(h);
    setEntryKey(key);
  };
  const onSelect = (h, playerId) => show(h, (playerId && entryWith(playerId, h)?.key) || openingEntry(h, rules));

  const onScore = (e, score) => {
    if (e.players.every((p) => scoreOf(p.id, hole) === score)) return; // already that score
    const corrected = rules.isAnswered(e, hole);
    const back = makeUndo(e, hole, scoreOf);
    const taken = saveScores(e.players.map((p) => ({ player_id: p.id, hole, score })));
    setUndo((u) => ({ ...back, taken, id: (u?.id ?? 0) + 1, text: scoredText(e, hole, score) }));
    const to = afterScore({ hole, entryKey: e.key, order, corrected }, rules);
    show(to.hole, to.entryKey);
  };

  const onUndo = () => {
    undoScores(undo.taken);
    show(undo.hole, undo.entryKey);
    setUndo(null);
  };

  const nameNote = !entry ? "" : entry.shared ? "one shared ball" : `(${hcpLabel(entry.players[0].handicap)})`;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, maxWidth: 560, width: "100%", margin: "0 auto" }}>
      <div style={{ ...styles.card, padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div style={{ minWidth: 0, fontSize: 13, color: THEME.textMuted }}>
          <b style={{ color: THEME.text }}>{activeFoursome.group_name}</b> • Code: <b>{activeFoursome.code}</b>
          {appSettings.multi_round_enabled ? (
            <>
              {" "}
              • <b>{rounds.find((r) => r.id === activeFoursome.round_id)?.label || "—"}</b>
            </>
          ) : null}
        </div>
        <button
          style={{ ...styles.smallBtn, flex: "none", minHeight: 44 }}
          onClick={() => {
            setActiveFoursome(null);
            setActivePlayers([]);
            setEntryCode("");
            setTab("code");
          }}
        >
          Switch Group
        </button>
      </div>

      <ScoreSheet
        players={activePlayers}
        order={order}
        pars={pars}
        holeNote={hole === 18 ? hole18Name(appSettings.hole18) : ""}
        strokeIndex={STROKE_INDEX}
        hole={hole}
        entry={entry}
        scoreOf={scoreOf}
        strokesOf={(id, h) => entryWith(id, h)?.strokes ?? 0}
        sharedOn={(id, h) => entryWith(id, h)?.players.map((p) => p.id) ?? [id]}
        nameNote={nameNote}
        maxScore={20}
        undo={undo}
        done={done}
        onSelect={onSelect}
        onScore={onScore}
        onUndo={onUndo}
        onUndoGone={() => setUndo(null)}
      >
        {/* Drinking Mode: + Drink / undo for everyone in the group on this hole (nothing shows when the mode is off) */}
        {drinking.enabled ? (
          <div style={{ borderTop: `1px solid ${THEME.border}`, marginTop: 6, paddingTop: 4 }}>
            <div style={{ fontSize: 12, color: THEME.textMuted, marginTop: 6 }}>Drinks on hole {hole}</div>
            {activePlayers.map((p) => (
              <DrinkControls key={p.id} player={p} hole={hole} roundId={activeFoursome.round_id} showName />
            ))}
          </div>
        ) : null}
      </ScoreSheet>
    </div>
  );
}
