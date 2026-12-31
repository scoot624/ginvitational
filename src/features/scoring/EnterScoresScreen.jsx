import { DrinkControls } from "../drinks/DrinkControls";
import { StrokeDots } from "../../components/StrokeMarks";
import { useSwipe } from "../../hooks/useSwipe";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { PARS, STROKE_INDEX } from "../../lib/course";
import { clampInt, hcpLabel } from "../../lib/golf";
import { strokesForEntry } from "../../lib/strokes";
import { THEME, styles } from "../../theme";

// Enter Scores, step 2: type each hole for your group.

export function EnterScoresScreen({ activeFoursome, setActiveFoursome, setActivePlayers, setEntryCode, setTab, hole, roundComplete, setRoundComplete, saveHoleThenNavigate, holeEntryGroups, activePlayers, holeInputs, setHoleInputs }) {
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
    scores,
  } = useEventDataContext();
  // everything the stroke marker needs to follow the same handicap rules the Leaderboard uses
  const strokeEnv = { games, gameTeams, gameTeamMembers, playersById, matches, matchPlayers, fieldOffset, STROKE_INDEX, roundId: activeFoursome?.round_id };

  // Swiping does what the two buttons do (it saves the hole first), except at the ends of the round: finishing takes a tap.
  const firstHole = clampInt(activeFoursome?.starting_hole, 1);
  const lastHole = firstHole === 1 ? 18 : firstHole - 1;
  const swipe = useSwipe((dir) => {
    if (roundComplete || hole === (dir === "next" ? lastHole : firstHole)) return;
    if (dir === "next") saveHoleThenNavigate(hole === 18 ? 1 : hole + 1);
    else saveHoleThenNavigate(hole === 1 ? 18 : hole - 1);
  });
  const holeIsIn = (h) =>
    activePlayers.length > 0 &&
    activePlayers.every((p) => scores.some((s) => s.player_id === p.id && clampInt(s.hole, 0) === h && s.round_id === activeFoursome?.round_id));

  return (
          <div style={styles.card}>
            <div style={styles.cardHeaderRow}>
              <div>
                <div style={styles.cardTitle}>Enter Scores</div>
                <div style={{ fontSize: 12, color: THEME.textMuted, marginTop: 6 }}>
                  Foursome: <b>{activeFoursome?.group_name}</b> • Code: <b>{activeFoursome?.code}</b>
                  {appSettings.multi_round_enabled && activeFoursome && (
                    <>
                      {" "}
                      • Round: <b>{rounds.find((r) => r.id === activeFoursome.round_id)?.label || "—"}</b>
                    </>
                  )}
                </div>
              </div>
              <button
                style={styles.smallBtn}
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

            <div {...swipe} data-testid="swipe-area" style={{ marginTop: 14, display: "grid", gap: 10, touchAction: "pan-y pinch-zoom" }}>
              {(() => {
                // Shotgun start: a group can start on any hole, plays 18 in
                // order from there, and wraps around (e.g. start on 10 ->
                // 10,11,...,18,1,2,...,9). "Last Hole"/"Save & Next" wrap
                // through 1<->18 instead of stopping dead at the ends, and
                // "starting hole" — not hole 1 — is this group's true start.
                const startingHole = clampInt(activeFoursome?.starting_hole, 1);
                const prevHole = hole === 1 ? 18 : hole - 1;
                const nextHole = hole === 18 ? 1 : hole + 1;

                if (roundComplete) {
                  return (
                    <div style={{ display: "grid", gap: 10 }}>
                      <div style={{ fontSize: 18, fontWeight: 950 }}>All 18 holes entered ✅</div>
                      <div style={styles.helpText}>
                        Your group is all set. Tap below if you need to go back and fix a hole.
                      </div>
                      <button
                        style={styles.smallBtn}
                        onClick={() => {
                          setRoundComplete(false);
                          saveHoleThenNavigate(prevHole);
                        }}
                      >
                        Review Last Hole
                      </button>
                    </div>
                  );
                }

                return (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(9, 1fr)", gap: 4 }}>
                      {PARS.map((_, i) => {
                        const h = i + 1;
                        const on = h === hole;
                        return (
                          <button
                            key={h}
                            type="button"
                            aria-label={`Hole ${h}${holeIsIn(h) ? ", scores in" : ""}`}
                            aria-pressed={on}
                            onClick={() => (on ? null : saveHoleThenNavigate(h))}
                            style={{ ...styles.smallBtn, padding: 0, minHeight: 40, letterSpacing: 0, background: on ? THEME.btnStrong : holeIsIn(h) ? THEME.btn : "transparent", border: `1px solid ${on ? THEME.accent : THEME.border}` }}
                          >
                            {h}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 18, fontWeight: 950 }}>
                      Hole {hole}{" "}
                      <span style={{ opacity: 0.75, fontWeight: 700 }}>(Par {PARS[hole - 1]})</span>
                    </div>

                    <div style={{ display: "grid", gap: 10 }}>
                      {holeEntryGroups(hole, activePlayers).map((grp) => {
                        const stroke = strokesForEntry({ players: grp.players, shared: grp.shared }, hole, strokeEnv);
                        return (
                        <div key={grp.key} style={drinking.enabled ? { ...styles.scoreRow, flexWrap: "wrap" } : styles.scoreRow}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <div style={{ fontWeight: 950, overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>
                                {grp.players.map((p) => `${p.name} (${hcpLabel(p.handicap)})`).join(" / ")}
                              </div>
                              {/* a dot per handicap stroke this player (or the shared ball) gets on this hole; a "+" gives one back */}
                              {stroke.strokes ? (
                                <span style={{ flex: "none", display: "inline-flex" }}>
                                  <StrokeDots n={stroke.strokes} size={10} />
                                </span>
                              ) : null}
                            </div>
                            {grp.shared ? (
                              <div style={{ fontSize: 12, color: THEME.textMuted }}>Team score — one shared ball</div>
                            ) : null}
                          </div>

                          <input
                            style={{ ...styles.input, width: 92, textAlign: "center", fontSize: 16, fontWeight: 900 }}
                            inputMode="numeric"
                            placeholder="—"
                            value={holeInputs[grp.players[0].id] ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setHoleInputs((prev) => {
                                const next = { ...prev };
                                for (const p of grp.players) next[p.id] = val;
                                return next;
                              });
                            }}
                          />

                          {/* Drinking Mode: + Drink / undo on their own full-width line (nothing shows when the mode is off).
                              A shared ball still logs drinks per person. */}
                          {drinking.enabled ? (
                            <div style={{ flexBasis: "100%" }}>
                              {grp.shared ? (
                                grp.players.map((p) => (
                                  <DrinkControls key={p.id} player={p} hole={hole} roundId={activeFoursome.round_id} showName />
                                ))
                              ) : (
                                <DrinkControls player={grp.players[0]} hole={hole} roundId={activeFoursome.round_id} />
                              )}
                            </div>
                          ) : null}
                        </div>
                        );
                      })}
                    </div>

                    <div style={styles.navRow}>
                      <button
                        style={styles.smallBtn}
                        disabled={hole === startingHole}
                        onClick={() => saveHoleThenNavigate(prevHole)}
                      >
                        Last Hole
                      </button>

                      <button
                        style={styles.bigBtn}
                        onClick={async () => {
                          const saved = await saveHoleThenNavigate(nextHole);
                          if (saved && nextHole === startingHole) setRoundComplete(true);
                        }}
                      >
                        {nextHole === startingHole ? "Save & Finish" : "Save & Next"}
                      </button>
                    </div>

                    <div style={styles.helpText}>
                      Type scores for your foursome, then hit <b>Save & Next</b> or swipe left. Swipe right to go back,
                      or tap any hole number. Moving to another hole saves this one. Leaving a box blank means “no score yet”.
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
  );
}
