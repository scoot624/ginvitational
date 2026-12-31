// One Quick Match: the live Nassau board, hole-by-hole score entry, and the share panel (link + QR code).
// Anyone with the match's link can watch and enter scores. The screen asks the database for the match every few seconds,
// so a second phone's scores show up on its own.

import { useEffect, useMemo, useRef, useState } from "react";
import { QrSvg } from "./QrSvg";
import { QuickScorecard } from "./QuickScorecard";
import { QuickSetupNotice } from "./QuickSetupNotice";
import { addQuickPress, deleteQuickMatch, loadQuickMatch, removeQuickPress, saveQuickHole } from "./quickApi";
import { StrokeDots } from "../../components/StrokeMarks";
import { useSwipe } from "../../hooks/useSwipe";
import { PARS, QUICK_MATCH_18TH, STROKE_INDEX } from "../../lib/course";
import { hcpLabel } from "../../lib/golf";
import { computeNassau, moneySummary, nassauSummary, playOrder, tallyNote } from "../../lib/nassau";
import { quickMatchLink } from "../../lib/quickLinks";
import { clearCurrentMatch, forgetMatch, loadQuickDraft, rememberMatch, saveCurrentMatch, saveQuickDraft } from "../../lib/quickStore";
import { SIDE_COLOR } from "../match/sideColor";
import { FONT_DISPLAY, THEME, styles } from "../../theme";

const POLL_MS = 6000;
const EXPIRES_MS = 3 * 24 * 60 * 60 * 1000;

const compute = (m) => computeNassau({ config: m.config, players: m.players, presses: m.presses || [] }, { scores: m.scores || {}, STROKE_INDEX, PARS });

/** The hole to start on when a match opens: the first one still to score, or the last one played when all 18 are in. */
function firstHole(m) {
  const r = compute(m);
  const order = playOrder(m.config?.startHole);
  return r.nextHole ?? order[order.length - 1];
}

const sideColor = (side) => SIDE_COLOR[side];

function Board({ result, match, onPress, onCancelPress, pressMsg }) {
  const strokesTotal = (idx) => result.strokes.reduce((n, s) => n + (s[idx] || 0), 0);
  const gets = match.players
    .map((p, idx) => ({ name: p.name, n: strokesTotal(idx), side: p.side }))
    .filter((p) => p.n !== 0 && match.config.handicapMode !== "gross");
  return (
    <div style={styles.card}>
      <div style={{ ...styles.cardTitle, fontSize: 20 }}>
        <span style={{ color: sideColor("a") }}>{result.nameA}</span>
        <span style={{ color: THEME.textFaint, fontSize: 14 }}> v </span>
        <span style={{ color: sideColor("b") }}>{result.nameB}</span>
      </div>
      <div style={{ marginTop: 6, fontSize: 24, fontWeight: 700, fontFamily: FONT_DISPLAY }}>{nassauSummary(result)}</div>
      <div data-testid="tally-note" style={{ fontSize: 12, color: THEME.textMuted }}>{tallyNote(result)}</div>
      {result.money && (
        <div data-testid="money" style={{ marginTop: 4, fontSize: 17, fontWeight: 800, color: result.money.now > 0 ? sideColor("a") : result.money.now < 0 ? sideColor("b") : THEME.text }}>
          {moneySummary(result)}
        </div>
      )}

      <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
        {result.bets.map((bet) => {
          const color = bet.leader ? sideColor(bet.leader) : THEME.text;
          const presserName = bet.by === "a" ? result.nameA : result.nameB;
          return (
            <div
              key={bet.id}
              data-testid={`row-${bet.id}`}
              style={{
                paddingTop: 10,
                borderTop: `1px solid ${THEME.border}`,
                marginLeft: bet.depth * 14,
                paddingLeft: bet.isPress ? 10 : 0,
                borderLeft: bet.isPress ? `3px solid ${sideColor(bet.by)}` : undefined,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
                <div style={{ fontWeight: 800, fontSize: bet.isPress ? 14 : undefined }}>
                  {bet.label}
                  {bet.value > 0 && <span style={{ fontWeight: 600, color: THEME.textMuted }}> · ${bet.value}</span>}
                </div>
                <div style={{ fontWeight: 700, color, textAlign: "right" }} data-testid={`bet-${bet.id}`}>
                  {bet.text}
                </div>
              </div>
              {bet.isPress && (
                <div style={{ fontSize: 12, color: THEME.textMuted }}>{bet.auto ? `Auto-press: ${presserName} went 2 down` : `Pressed by ${presserName}`}</div>
              )}
              <div style={{ display: "flex", gap: 3, marginTop: 8 }} aria-hidden="true">
                {bet.order.map((h, i) => {
                  const seen = bet.holes[i];
                  return (
                    <div
                      key={h}
                      title={`Hole ${h}`}
                      style={{
                        flex: "1 1 0",
                        height: 10,
                        borderRadius: 3,
                        background: !seen ? "transparent" : seen.result === "a" ? sideColor("a") : seen.result === "b" ? sideColor("b") : THEME.textFaint,
                        border: seen ? "none" : `1px solid ${THEME.border}`,
                      }}
                    />
                  );
                })}
              </div>
              {(bet.canPress || bet.removable) && (
                <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  {bet.canPress && (
                    <button
                      type="button"
                      style={{ ...styles.smallBtn, minHeight: 44 }}
                      aria-label={`${bet.canPress.by === "a" ? result.nameA : result.nameB} press ${bet.label} from hole ${bet.canPress.from}`}
                      onClick={() => onPress(bet)}
                    >
                      {bet.canPress.by === "a" ? result.nameA : result.nameB}: Press from hole {bet.canPress.from}
                    </button>
                  )}
                  {bet.removable && (
                    <button type="button" style={{ ...styles.smallBtn, minHeight: 44, color: THEME.textMuted }} onClick={() => onCancelPress(bet)}>
                      Cancel this press
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {result.birdies && (
          <div data-testid="row-birdies" style={{ paddingTop: 10, borderTop: `1px solid ${THEME.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
              <div style={{ fontWeight: 800 }}>
                Birdies (gross)
                {result.birdies.value > 0 && <span style={{ fontWeight: 600, color: THEME.textMuted }}> · ${result.birdies.value}{result.birdies.each ? " each" : ""}</span>}
              </div>
              <div style={{ fontWeight: 700, color: result.birdies.leader ? sideColor(result.birdies.leader) : THEME.text, textAlign: "right" }} data-testid="bet-birdies">
                {result.birdies.text}
              </div>
            </div>
            {result.birdies.made.map((m) => (
              <div key={m.index} style={{ fontSize: 12, color: THEME.textMuted, marginTop: 4 }}>
                <b style={{ color: sideColor(m.side) }}>{m.name}</b>: hole{m.holes.length === 1 ? "" : "s"} {m.holes.join(", ")}
              </div>
            ))}
          </div>
        )}
      </div>

      {pressMsg && (
        <div role="alert" style={{ marginTop: 10, padding: 10, borderRadius: 12, background: "rgba(153,75,62,0.12)", border: "1px solid rgba(153,75,62,0.4)", fontSize: 13 }}>
          {pressMsg}
        </div>
      )}

      {gets.length > 0 && (
        <div style={{ ...styles.helpText, marginTop: 12 }}>
          Strokes: {gets.map((p) => `${p.name} ${p.n > 0 ? `gets ${p.n}` : `gives back ${-p.n}`}`).join(" · ")}. They fall on the hardest holes first.
        </div>
      )}
    </div>
  );
}

function HoleNav({ result, hole, setHole }) {
  const rows = [
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
    [10, 11, 12, 13, 14, 15, 16, 17, 18],
  ];
  return (
    <div style={{ display: "grid", gap: 4 }}>
      {rows.map((row, r) => (
        <div key={r} style={{ display: "grid", gridTemplateColumns: "repeat(9, 1fr)", gap: 4 }}>
          {row.map((h) => {
            const res = result.holes[h - 1];
            const on = h === hole;
            return (
              <button
                key={h}
                type="button"
                aria-label={`Hole ${h}`}
                aria-pressed={on}
                onClick={() => setHole(h)}
                style={{
                  minHeight: 40,
                  padding: 0,
                  borderRadius: 10,
                  cursor: "pointer",
                  fontWeight: 800,
                  fontSize: 14,
                  color: THEME.text,
                  background: on ? THEME.btnStrong : "rgba(22,35,29,0.05)",
                  borderTop: on ? `2px solid ${THEME.accent}` : `1px solid ${THEME.border}`,
                  borderLeft: on ? `2px solid ${THEME.accent}` : `1px solid ${THEME.border}`,
                  borderRight: on ? `2px solid ${THEME.accent}` : `1px solid ${THEME.border}`,
                  borderBottom: res
                    ? `4px solid ${res.result === "a" ? sideColor("a") : res.result === "b" ? sideColor("b") : THEME.textFaint}`
                    : on
                    ? `2px solid ${THEME.accent}`
                    : `1px solid ${THEME.border}`,
                }}
              >
                {h}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function ScoreEntry({ match, result, hole, setHole, onSaved, id, setPoll }) {
  const [drafts, setDrafts] = useState(() => loadQuickDraft(id)); // hole -> { playerIndex: "4" } typed but not saved
  useEffect(() => saveQuickDraft(id, drafts), [id, drafts]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const par = PARS[hole - 1];
  const si = STROKE_INDEX[hole - 1];
  const draft = drafts[hole] || {};
  const serverScore = (idx) => (match.scores?.[String(idx)] || {})[String(hole)];
  const valueOf = (idx) => (draft[idx] !== undefined ? draft[idx] : serverScore(idx) != null ? String(serverScore(idx)) : "");
  const dirty = Object.keys(draft).length > 0;
  const setValue = (idx, v) => {
    setNote("");
    setDrafts((d) => ({ ...d, [hole]: { ...(d[hole] || {}), [idx]: v } }));
  };

  const res = result.holes[hole - 1];
  const holeLine = res
    ? res.result === "h"
      ? `Hole ${hole} halved`
      : `${res.result === "a" ? result.nameA : result.nameB} wins hole ${hole} (net ${res.a} v ${res.b})`
    : "";

  const unsaved = Object.keys(drafts).filter((h) => Number(h) !== hole && Object.keys(drafts[h] || {}).length > 0);

  // Saves this hole, then shows `target` (or, with no target, the next hole still to score).
  // Moving on never waits for a signal: if the save fails the scores stay on the phone and the hole is listed as not saved.
  const save = async (target = null) => {
    setError("");
    const payload = {};
    for (const [idx, raw] of Object.entries(draft)) {
      const t = String(raw).trim();
      if (t === "") payload[idx] = null;
      else if (/^\d{1,2}$/.test(t) && +t >= 1 && +t <= 30) payload[idx] = +t;
      else {
        setError(`"${raw}" isn't a score. Use a whole number from 1 to 30.`);
        return;
      }
    }
    setBusy(true);
    setPoll(false);
    try {
      const scores = await saveQuickHole(id, hole, payload);
      setDrafts((d) => {
        const rest = { ...d };
        delete rest[hole];
        return rest;
      });
      onSaved(scores, hole, target);
      setNote(`Hole ${hole} saved ✓`);
    } catch (e) {
      setNote("");
      if (target == null) setError(`Couldn't save: ${e.message}. Your scores are still here, so tap Save again.`);
      else setHole(target);
    } finally {
      setBusy(false);
      setPoll(true);
    }
  };

  const chips = [par - 1, par, par + 1, par + 2, par + 3].filter((n) => n >= 1);
  const order = playOrder(match.config.startHole);
  const at = order.indexOf(hole);
  const goTo = (target) => {
    if (busy || target == null || target === hole) return;
    if (dirty) return save(target);
    setError("");
    setNote("");
    setHole(target);
  };
  const swipe = useSwipe((dir) => goTo(order[at + (dir === "next" ? 1 : -1)]));

  return (
    <div style={styles.card}>
      <div style={styles.cardHeaderRow}>
        <div style={styles.cardTitle}>Enter scores</div>
        <div style={{ fontSize: 13, color: THEME.textMuted }}>Swipe or tap to change holes</div>
      </div>
      <div style={{ marginTop: 10 }}>
        <HoleNav result={result} hole={hole} setHole={goTo} />
      </div>

      <div {...swipe} data-testid="swipe-area" style={{ touchAction: "pan-y pinch-zoom" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 14 }}>
        <button type="button" style={{ ...styles.smallBtn, minHeight: 44 }} disabled={at <= 0} onClick={() => goTo(order[at - 1])} aria-label="Previous hole">
          ‹ Prev
        </button>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700 }}>
            Hole {hole}
            {hole === 18 ? ` (${QUICK_MATCH_18TH})` : ""}
          </div>
          <div style={{ fontSize: 12, color: THEME.textMuted }}>
            Par {par} · Stroke index {si}
          </div>
        </div>
        <button type="button" style={{ ...styles.smallBtn, minHeight: 44 }} disabled={at >= order.length - 1} onClick={() => goTo(order[at + 1])} aria-label="Next hole">
          Next ›
        </button>
      </div>

      <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
        {[...result.sideA, ...result.sideB].map((p) => {
          const v = valueOf(p.index);
          const n = result.strokes[hole - 1][p.index];
          return (
            <div key={p.index} style={{ padding: "10px 10px 10px 12px", borderRadius: 12, borderTop: `1px solid ${THEME.border}`, borderRight: `1px solid ${THEME.border}`, borderBottom: `1px solid ${THEME.border}`, borderLeft: `5px solid ${sideColor(match.players[p.index].side)}`, background: "rgba(22,35,29,0.025)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                  <div style={{ fontSize: 12, color: THEME.textMuted, display: "flex", gap: 6, alignItems: "center", minHeight: 16 }}>
                    {match.config.handicapMode === "gross" ? "No handicaps" : `Handicap ${hcpLabel(p.handicap)}`} <StrokeDots n={n} size={7} />
                  </div>
                </div>
                <input
                  aria-label={`${p.name}'s score on hole ${hole}`}
                  value={v}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={2}
                  placeholder="–"
                  onChange={(e) => setValue(p.index, e.target.value.replace(/\D/g, "").slice(0, 2))}
                  style={{ ...styles.input, width: 64, textAlign: "center", fontSize: 24, fontWeight: 800, padding: "8px 4px" }}
                />
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                {chips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={v === String(c)}
                    aria-label={`${p.name} scored ${c}`}
                    onClick={() => setValue(p.index, v === String(c) ? "" : String(c))}
                    style={{
                      ...styles.smallBtn,
                      flex: "1 1 0",
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      background: v === String(c) ? THEME.btnStrong : "rgba(22,35,29,0.05)",
                      border: `1px solid ${v === String(c) ? THEME.accent : THEME.border}`,
                    }}
                  >
                    {c}
                  </button>
                ))}
                <button type="button" aria-label={`Clear ${p.name}'s score`} title="Clear (picked up)" onClick={() => setValue(p.index, "")} style={{ ...styles.smallBtn, minHeight: 44, minWidth: 44, padding: 0, color: THEME.textMuted }}>
                  ✕
                </button>
              </div>
            </div>
          );
        })}
      </div>

      </div>

      {holeLine && <div style={{ marginTop: 10, fontSize: 13, fontWeight: 700 }}>{holeLine}</div>}
      {error && (
        <div role="alert" style={{ marginTop: 10, padding: 10, borderRadius: 12, background: "rgba(153,75,62,0.12)", border: "1px solid rgba(153,75,62,0.4)", fontSize: 13 }}>
          {error}
        </div>
      )}
      {unsaved.length > 0 && (
        <div role="alert" style={{ marginTop: 10, padding: 10, borderRadius: 12, background: "rgba(153,75,62,0.12)", border: "1px solid rgba(153,75,62,0.4)", fontSize: 13 }}>
          Not saved yet: hole{unsaved.length === 1 ? "" : "s"} {unsaved.join(", ")}. The scores are still on this phone. Go back to {unsaved.length === 1 ? "it" : "each one"} and tap Save.
        </div>
      )}
      <button type="button" disabled={busy || !dirty} onClick={() => save()} style={{ ...styles.bigBtn, width: "100%", marginTop: 12, minHeight: 52, background: dirty ? THEME.btnStrong : THEME.btn, opacity: dirty ? 1 : 0.6 }}>
        {busy ? "Saving…" : `Save hole ${hole}`}
      </button>
      <div style={{ ...styles.helpText, marginTop: 8, minHeight: 16 }}>
        {note || "In four-ball, leave a partner blank if they picked up: the other partner's score counts."}
      </div>
    </div>
  );
}

function SharePanel({ match, id, onHome }) {
  const link = quickMatchLink(window.location.origin, id);
  const [copied, setCopied] = useState(false);
  const expires = new Date(new Date(match.created_at).getTime() + EXPIRES_MS);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  return (
    <div style={styles.card}>
      <div style={styles.cardTitle}>Share this match</div>
      <div style={styles.helpText}>
        Anyone with this link or QR code can watch and enter scores. Nobody can find the match any other way. It deletes itself on{" "}
        {expires.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}.
      </div>
      <div style={{ display: "grid", justifyItems: "center", marginTop: 12 }}>
        <QrSvg text={link} size={190} />
      </div>
      <div style={{ marginTop: 12, padding: 10, borderRadius: 12, border: `1px solid ${THEME.border}`, background: "rgba(22,35,29,0.05)", fontSize: 12, wordBreak: "break-all" }}>{link}</div>
      <div style={{ display: "grid", gridTemplateColumns: canShare ? "1fr 1fr" : "1fr", gap: 8, marginTop: 10 }}>
        <button
          type="button"
          style={{ ...styles.smallBtn, minHeight: 46 }}
          onClick={() => {
            Promise.resolve(navigator.clipboard?.writeText(link)).then(
              () => setCopied(true),
              () => setCopied(false)
            );
          }}
        >
          {copied ? "Copied ✅" : "Copy link"}
        </button>
        {canShare && (
          <button type="button" style={{ ...styles.smallBtn, minHeight: 46 }} onClick={() => navigator.share({ title: "Quick Match", url: link }).catch(() => {})}>
            Share…
          </button>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        <button type="button" style={{ ...styles.smallBtn, minHeight: 46 }} onClick={onHome}>
          ‹ New match
        </button>
        <button
          type="button"
          style={{ ...styles.dangerBtn, minHeight: 46 }}
          onClick={async () => {
            if (!window.confirm("Delete this match for everyone? This can't be undone.")) return;
            try {
              await deleteQuickMatch(id);
              forgetMatch(id);
              onHome();
            } catch (e) {
              window.alert(`Couldn't delete it: ${e.message}`);
            }
          }}
        >
          Delete this match
        </button>
      </div>
    </div>
  );
}

export function QuickMatchGame({ id, onHome }) {
  const [match, setMatch] = useState(null);
  const [state, setState] = useState("loading"); // loading | ready | gone | error | notSetUp
  const [loadError, setLoadError] = useState("");
  const [hole, setHole] = useState(null);
  const [polling, setPolling] = useState(true);
  const [pressSetup, setPressSetup] = useState(null); // which database change pressing by hand is waiting on
  const [pressMsg, setPressMsg] = useState("");
  const seq = useRef(0); // a poll that started before a save finished must not overwrite the saved scores

  useEffect(() => {
    if (!polling) return undefined;
    let stop = false;
    const tick = async () => {
      const mine = ++seq.current;
      try {
        const m = await loadQuickMatch(id);
        if (stop || mine !== seq.current) return;
        if (!m) {
          clearCurrentMatch();
          setState("gone");
          return;
        }
        setMatch(m);
        setState("ready");
        setLoadError("");
        saveCurrentMatch(id);
        const unsaved = Number(Object.keys(loadQuickDraft(id))[0]); // reopen on the hole with typed scores
        setHole((h) => h ?? (unsaved || firstHole(m)));
        const r = compute(m);
        rememberMatch({ id, title: `${r.nameA} v ${r.nameB}` });
      } catch (e) {
        if (stop) return;
        if (e.notSetUp) setState("notSetUp");
        else setLoadError(e.message);
      }
    };
    tick();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") tick();
    }, POLL_MS);
    // coming back to the app (screen unlocked, switched back from another app) shows the latest at once
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id, polling]);

  const result = useMemo(() => (match ? compute(match) : null), [match]);

  // Pressing: a press is saved with the match and starts a new bet. Both ask first, and both take effect on every phone.
  const changePresses = async (action) => {
    setPressMsg("");
    seq.current++; // a poll already on its way must not overwrite this
    try {
      const presses = await action();
      seq.current++;
      setMatch((m) => ({ ...m, presses }));
    } catch (e) {
      // an Auto match needs the database to accept hand presses (migration 0019)
      if (e.notSetUp) setPressSetup("presses");
      else if (match?.config?.presses === "auto" && /not set up for manual presses/.test(e.message)) setPressSetup("autoPress");
      else setPressMsg(`Couldn't do that: ${e.message}`);
    }
  };
  const pressBet = (bet) => {
    const who = bet.canPress.by === "a" ? result.nameA : result.nameB;
    const last = bet.order[bet.order.length - 1];
    const runs = bet.canPress.from === last ? `is on hole ${last} only` : `starts on hole ${bet.canPress.from} and runs to hole ${last}`;
    if (!window.confirm(`${who} presses the ${bet.label} from hole ${bet.canPress.from}?\n\nA new bet${bet.value > 0 ? ` for $${bet.value}` : ""} ${runs}.`)) return;
    changePresses(() => addQuickPress(id, bet.canPress));
  };
  const cancelPress = (bet) => {
    if (!window.confirm(`Cancel ${bet.label}? Nothing has been played in it.`)) return;
    changePresses(() => removeQuickPress(id, bet.id));
  };

  if (state === "notSetUp") return <QuickSetupNotice />;
  if (state === "gone") {
    return (
      <div style={styles.card}>
        <div style={styles.cardTitle}>Match not found</div>
        <div style={styles.helpText}>This match doesn't exist any more. Matches delete themselves after 3 days, and anyone can delete one from its share panel.</div>
        <button
          type="button"
          style={{ ...styles.bigBtn, marginTop: 12, width: "100%" }}
          onClick={() => {
            forgetMatch(id);
            onHome();
          }}
        >
          Start a new match
        </button>
      </div>
    );
  }
  if (!match || !result || hole == null) {
    return (
      <div style={styles.card}>
        <div style={styles.helpText}>{loadError ? `Couldn't load the match: ${loadError}` : "Loading the match…"}</div>
      </div>
    );
  }

  return (
    <>
      {loadError && (
        <div role="alert" style={{ ...styles.card, border: `1px solid ${THEME.danger}`, fontSize: 13 }}>
          Can't reach the database right now ({loadError}). What you see may be out of date; trying again…
        </div>
      )}
      {pressSetup && <QuickSetupNotice which={pressSetup} />}
      <Board result={result} match={match} onPress={pressBet} onCancelPress={cancelPress} pressMsg={pressMsg} />
      <ScoreEntry
        key={id}
        match={match}
        result={result}
        hole={hole}
        setHole={setHole}
        id={id}
        setPoll={setPolling}
        onSaved={(scores, savedHole, target) => {
          const next = { ...match, scores };
          setMatch(next);
          const r = compute(next);
          setHole(target ?? r.nextHole ?? savedHole);
        }}
      />
      <QuickScorecard match={match} result={result} />
      <SharePanel match={match} id={id} onHome={onHome} />
    </>
  );
}
