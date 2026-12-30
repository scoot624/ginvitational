// The Quick Match start screen: who is playing, handicaps or not, where you start, and a Start button.
// Also lists this phone's recent matches (kept on the phone only) and names it has seen before.

import { useRef, useState } from "react";
import { QuickSetupNotice } from "./QuickSetupNotice";
import { createQuickMatch } from "./quickApi";
import { QUICK_HANDICAP_MODES, QUICK_PRESS_MODES, buildNewMatch } from "../../lib/nassau";
import { forgetMatch, forgetPlayer, loadRecentMatches, loadSavedPlayers, rememberMatch, rememberPlayers } from "../../lib/quickStore";
import { hcpLabel } from "../../lib/golf";
import { SIDE_COLOR } from "../match/sideColor";
import { THEME, styles } from "../../theme";

const emptyRows = () => [0, 1, 2, 3].map(() => ({ name: "", hcp: "" }));

function Choice({ options, value, onChange }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${options.length}, 1fr)`, gap: 8 }}>
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          style={{
            ...styles.smallBtn,
            minHeight: 46,
            background: value === v ? THEME.btnStrong : "rgba(22,35,29,0.05)",
            border: `1px solid ${value === v ? THEME.accent : THEME.border}`,
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const when = (at) => {
  const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (mins < 2) return "just now";
  if (mins < 90) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  return hrs < 36 ? `${hrs} hr ago` : `${Math.round(hrs / 24)} days ago`;
};

export function NewQuickMatch({ onStarted, onOpen }) {
  const [perSide, setPerSide] = useState(1);
  const [rows, setRows] = useState(emptyRows);
  const [handicapMode, setHandicapMode] = useState("off_lowest");
  const [startHole, setStartHole] = useState(1);
  const [presses, setPresses] = useState("off");
  const [birdies, setBirdies] = useState(false);
  const [values, setValues] = useState({ front: "", back: "", overall: "", birdies: "" });
  const [error, setError] = useState("");
  const [notSetUp, setNotSetUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(() => loadSavedPlayers());
  const [recent, setRecent] = useState(() => loadRecentMatches());
  const nameRefs = useRef([]);

  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const shown = perSide === 2 ? 4 : 2;
  const used = new Set(rows.slice(0, shown).map((r) => r.name.trim().toLowerCase()).filter(Boolean));

  const pick = (p) => {
    const slot = rows.slice(0, shown).findIndex((r) => !r.name.trim());
    if (slot >= 0) setRow(slot, { name: p.name, hcp: p.handicap < 0 ? `+${-p.handicap}` : String(p.handicap) });
  };

  const start = async () => {
    setError("");
    const built = buildNewMatch({ perSide, rows, handicapMode, startHole, presses, birdies, values });
    if (built.error) {
      setError(built.error);
      nameRefs.current[built.field]?.focus();
      return;
    }
    setBusy(true);
    try {
      const id = await createQuickMatch(built.config, built.players);
      rememberPlayers(built.players.map((p) => ({ name: p.name, handicap: p.handicap })));
      rememberMatch({ id, title: built.title });
      onStarted(id);
    } catch (e) {
      if (e.notSetUp) setNotSetUp(true);
      else setError(`Couldn't start the match: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const sideBlock = (side, label) => (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.4, textTransform: "uppercase", color: SIDE_COLOR[side] }}>{label}</div>
      {Array.from({ length: perSide }, (_, k) => {
        const i = (side === "a" ? 0 : perSide) + k;
        const plus = rows[i].hcp.trim().startsWith("+");
        return (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 64px 44px", gap: 8, alignItems: "end" }}>
            <label style={styles.label}>
              Name
              <input
                ref={(el) => (nameRefs.current[i] = el)}
                style={{ ...styles.input, width: "100%", minWidth: 0, boxSizing: "border-box" }}
                value={rows[i].name}
                maxLength={30}
                autoComplete="off"
                autoCapitalize="words"
                placeholder={side === "a" ? "e.g. Scott Jones" : "e.g. Dan Reed"}
                onChange={(e) => setRow(i, { name: e.target.value })}
              />
            </label>
            <label style={styles.label}>
              Handicap
              <input
                style={{ ...styles.input, width: "100%", minWidth: 0, boxSizing: "border-box", textAlign: "center", opacity: handicapMode === "gross" ? 0.4 : 1 }}
                value={rows[i].hcp}
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                disabled={handicapMode === "gross"}
                placeholder="8"
                onChange={(e) => setRow(i, { hcp: e.target.value.replace(/[^0-9+-]/g, "") })}
              />
            </label>
            <button
              type="button"
              title="Plus handicap (a scratch-or-better player who gives strokes back)"
              aria-label="Plus handicap"
              aria-pressed={plus}
              disabled={handicapMode === "gross"}
              style={{ ...styles.smallBtn, minHeight: 44, padding: 0, background: plus ? THEME.btnStrong : "rgba(22,35,29,0.05)", border: `1px solid ${plus ? THEME.accent : THEME.border}` }}
              onClick={() => setRow(i, { hcp: plus ? rows[i].hcp.replace(/^\+/, "") : `+${rows[i].hcp.replace(/^[+-]/, "")}` })}
            >
              +
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      {notSetUp && <QuickSetupNotice />}

      <div style={styles.card}>
        <div style={styles.cardTitle}>New match</div>
        <div style={styles.helpText}>
          A <b>Nassau</b> is three bets in one round: the front nine, the back nine and the whole 18. Anyone with the match link can
          watch and enter scores. Played from the Blue tees.
        </div>

        <div style={{ display: "grid", gap: 14, marginTop: 14 }}>
          <Choice options={[[1, "1 v 1"], [2, "2 v 2 (four-ball)"]]} value={perSide} onChange={setPerSide} />

          {saved.length > 0 && (
            <div>
              <div style={{ fontSize: 12, color: THEME.textMuted, marginBottom: 6 }}>Played with before. Tap to add:</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {saved.map((p) => (
                  <span key={p.name} style={{ display: "inline-flex", alignItems: "center", borderRadius: 999, border: `1px solid ${THEME.border}`, background: used.has(p.name.toLowerCase()) ? "transparent" : THEME.btn, opacity: used.has(p.name.toLowerCase()) ? 0.45 : 1 }}>
                    <button type="button" disabled={used.has(p.name.toLowerCase())} onClick={() => pick(p)} style={{ background: "none", border: 0, padding: "8px 4px 8px 12px", cursor: "pointer", color: THEME.text, fontWeight: 700, fontSize: 13 }}>
                      {p.name} ({hcpLabel(p.handicap)})
                    </button>
                    <button
                      type="button"
                      aria-label={`Forget ${p.name}`}
                      title="Forget this name"
                      onClick={() => {
                        forgetPlayer(p.name);
                        setSaved(loadSavedPlayers());
                      }}
                      style={{ background: "none", border: 0, padding: "8px 10px 8px 4px", cursor: "pointer", color: THEME.textFaint, fontSize: 14 }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {sideBlock("a", perSide === 2 ? "Team 1" : "Player 1")}
          <div style={{ textAlign: "center", fontSize: 12, color: THEME.textFaint, fontWeight: 800 }}>VERSUS</div>
          {sideBlock("b", perSide === 2 ? "Team 2" : "Player 2")}

          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 12, color: THEME.textMuted }}>Handicaps</div>
            <Choice options={Object.entries(QUICK_HANDICAP_MODES)} value={handicapMode} onChange={setHandicapMode} />
            <div style={{ fontSize: 12, color: THEME.textMuted }}>
              {handicapMode === "off_lowest"
                ? "The lowest handicap plays to scratch; everyone else gets the difference as strokes, on the hardest holes first."
                : "Everyone plays off scratch: the lowest gross score wins each hole."}
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 12, color: THEME.textMuted }}>Presses</div>
            <Choice options={Object.entries(QUICK_PRESS_MODES)} value={presses} onChange={setPresses} />
            <div style={{ fontSize: 12, color: THEME.textMuted }}>
              {presses === "off"
                ? "Just the three bets."
                : presses === "manual"
                ? "A Press button appears for whoever is behind in a bet. A press is a new bet from the next hole to the end of that nine (or the 18)."
                : "When a side goes 2 down in a bet, a press starts by itself on the next hole. Each bet presses once this way."}
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 12, color: THEME.textMuted }}>Birdie bet</div>
            <Choice options={[[false, "No birdie bet"], [true, "Most birdies"]]} value={birdies} onChange={setBirdies} />
            <div style={{ fontSize: 12, color: THEME.textMuted }}>
              {birdies
                ? `One more bet: the side with more gross birdies over the round. Handicap strokes don't count, an eagle counts as one${perSide === 2 ? ", and every player's birdie counts" : ""}.`
                : "Birdies only matter for winning holes."}
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 12, color: THEME.textMuted }}>Bet values (optional)</div>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${birdies ? 4 : 3}, minmax(0, 1fr))`, gap: 8 }}>
              {[["front", "Front 9"], ["back", "Back 9"], ["overall", "Overall"], ...(birdies ? [["birdies", "Birdies"]] : [])].map(([key, label]) => (
                <label key={key} style={styles.label}>
                  {label} $
                  <input
                    style={{ ...styles.input, width: "100%", minWidth: 0, boxSizing: "border-box", textAlign: "center" }}
                    value={values[key]}
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="off"
                    placeholder="0"
                    onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value.replace(/\D/g, "") }))}
                  />
                </label>
              ))}
            </div>
            <div style={{ fontSize: 12, color: THEME.textMuted }}>
              {perSide === 2 ? "The amount is per player. " : ""}
              {presses !== "off" ? "A press is worth the same as the bet it came from. " : ""}The app only keeps score; no money moves through it.
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 12, color: THEME.textMuted }}>Starting hole</div>
            <Choice options={[[1, "Hole 1"], [10, "Hole 10"]]} value={startHole} onChange={setStartHole} />
          </div>

          {error && (
            <div role="alert" style={{ padding: 10, borderRadius: 12, background: "rgba(153,75,62,0.12)", border: "1px solid rgba(153,75,62,0.4)", fontSize: 13 }}>
              {error}
            </div>
          )}

          <button type="button" style={{ ...styles.bigBtn, minHeight: 52, background: THEME.btnStrong }} disabled={busy} onClick={start}>
            {busy ? "Starting…" : "Start match"}
          </button>
        </div>
      </div>

      {recent.length > 0 && (
        <div style={styles.card}>
          <div style={styles.cardTitle}>My recent matches</div>
          <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
            {recent.map((m) => (
              <div key={m.id} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
                <button type="button" style={{ ...styles.smallBtn, textAlign: "left", minHeight: 46 }} onClick={() => onOpen(m.id)}>
                  <div style={{ fontWeight: 800 }}>{m.title}</div>
                  <div style={{ fontSize: 12, color: THEME.textMuted, fontWeight: 500 }}>{when(m.at)}</div>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${m.title} from this list`}
                  title="Remove from this list (the match itself isn't deleted)"
                  style={{ ...styles.smallBtn, minHeight: 46 }}
                  onClick={() => {
                    forgetMatch(m.id);
                    setRecent(loadRecentMatches());
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
