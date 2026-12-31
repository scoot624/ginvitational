// One Quick Match: the live Nassau board, hole-by-hole score entry, and the share panel (link + QR code).
// Anyone with the match's link can watch and enter scores. The screen asks the database for the match every few seconds,
// so a second phone's scores show up on its own.

import { useEffect, useMemo, useRef, useState } from "react";
import { QrSvg } from "./QrSvg";
import { QuickScorecard } from "./QuickScorecard";
import { QuickScoring } from "./QuickScoring";
import { QuickSetupNotice } from "./QuickSetupNotice";
import { addQuickPress, deleteQuickMatch, loadQuickMatch, removeQuickPress } from "./quickApi";
import { PARS, STROKE_INDEX } from "../../lib/course";
import { computeNassau, moneySummary, nassauSummary, playOrder, tallyNote } from "../../lib/nassau";
import { withUnsent } from "../../lib/quickScorecard";
import { quickMatchLink } from "../../lib/quickLinks";
import { clearCurrentMatch, forgetMatch, rememberMatch, saveCurrentMatch } from "../../lib/quickStore";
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

export function QuickMatchGame({ id, onHome, scoring, listen }) {
  const [match, setMatch] = useState(null);
  const [state, setState] = useState("loading"); // loading | ready | gone | error | notSetUp
  const [loadError, setLoadError] = useState("");
  const [pressSetup, setPressSetup] = useState(null); // which database change pressing by hand is waiting on
  const [pressMsg, setPressMsg] = useState("");
  const seq = useRef(0); // a poll that started before a save finished must not overwrite the saved scores

  // Scores this phone just sent: show the database's answer, and ignore any poll that set off before it.
  useEffect(() => {
    listen((matchId, scores) => {
      if (matchId !== id) return;
      seq.current++;
      setMatch((m) => (m ? { ...m, scores } : m));
    });
    return () => listen(null);
  }, [id, listen]);

  useEffect(() => {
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
  }, [id]);

  // What this phone shows: the match, with the scores it hasn't sent yet on top.
  const shown = useMemo(() => (match ? { ...match, scores: withUnsent(match.scores, scoring.queue, id) } : null), [match, scoring.queue, id]);
  const result = useMemo(() => (shown ? compute(shown) : null), [shown]);
  const betsRef = useRef(null);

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
  if (!match || !result) {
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
      <div style={{ ...styles.card, padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div data-testid="summary" style={{ minWidth: 0, fontSize: 14, overflowWrap: "anywhere" }}>
          <b>{nassauSummary(result)}</b>
          {result.money ? <div style={{ fontSize: 12, color: THEME.textMuted }}>{moneySummary(result)}</div> : null}
        </div>
        <button type="button" style={{ ...styles.smallBtn, flex: "none", minHeight: 44 }} onClick={() => void betsRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })}>
          Bets ↓
        </button>
      </div>
      <QuickScoring id={id} match={shown} result={result} scoring={scoring} startOn={firstHole(shown)} />
      <div ref={betsRef} style={{ scrollMarginTop: 8 }}>
        <Board result={result} match={match} onPress={pressBet} onCancelPress={cancelPress} pressMsg={pressMsg} />
      </div>
      <QuickScorecard match={shown} result={result} />
      <SharePanel match={match} id={id} onHome={onHome} />
    </>
  );
}
