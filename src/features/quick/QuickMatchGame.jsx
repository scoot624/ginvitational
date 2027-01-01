// One Quick Match: score entry with its scorecard, the bets underneath, and buttons to share the match.
// Anyone with the match's link can watch and enter scores. The screen asks the database for the match every few seconds,
// so a second phone's scores show up on its own.

import { useEffect, useMemo, useRef, useState } from "react";
import { QuickScoring } from "./QuickScoring";
import { QuickSetupNotice } from "./QuickSetupNotice";
import { addQuickPress, loadQuickMatch, removeQuickPress } from "./quickApi";
import { STROKE_INDEX, parsFor } from "../../lib/course";
import { computeNassau, dollars, moneySummary, nassauSummary, playOrder } from "../../lib/nassau";
import { withUnsent } from "../../lib/quickScorecard";
import { quickMatchLink } from "../../lib/quickLinks";
import { clearCurrentMatch, forgetMatch, rememberMatch, saveCurrentMatch } from "../../lib/quickStore";
import { SIDE_COLOR } from "../match/sideColor";
import { THEME, styles } from "../../theme";

const POLL_MS = 6000;

const compute = (m) => computeNassau({ config: m.config, players: m.players, presses: m.presses || [] }, { scores: m.scores || {}, STROKE_INDEX, PARS: parsFor(m.config?.hole18) });

/** The hole to start on when a match opens: the first one still to score, or the last one played when all 18 are in. */
function firstHole(m) {
  const r = compute(m);
  const order = playOrder(m.config?.startHole);
  return r.nextHole ?? order[order.length - 1];
}

const sideColor = (side) => SIDE_COLOR[side];

// The bets, one line each: what it is on the left, where it stands on the right.
const line = { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", padding: "10px 0", borderTop: `1px solid ${THEME.border}` };
const worth = { fontWeight: 500, color: THEME.textMuted };

function Board({ result, onPress, onCancelPress, pressMsg }) {
  return (
    <div style={styles.card}>
      <div style={{ ...styles.cardTitle, marginBottom: 8 }}>Bets</div>
      {result.bets.map((bet) => (
        <div key={bet.id} data-testid={`row-${bet.id}`}>
          <div style={{ ...line, paddingLeft: bet.depth * 16 }}>
            <div style={{ flex: "none", fontWeight: bet.isPress ? 500 : 800, fontSize: bet.isPress ? 14 : undefined }}>
              {bet.isPress ? `Press from ${bet.from}` : bet.label}
              {bet.value > 0 && <span style={worth}> · {dollars(bet.value)}</span>}
            </div>
            <div style={{ fontWeight: 700, color: bet.leader ? sideColor(bet.leader) : THEME.textMuted, textAlign: "right" }} data-testid={`bet-${bet.id}`}>
              {bet.text}
            </div>
          </div>
          {(bet.canPress || bet.removable) && (
            <div style={{ display: "flex", justifyContent: "flex-end", paddingBottom: 10 }}>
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
      ))}
      {result.birdies && (
        <div data-testid="row-birdies" style={line}>
          <div style={{ flex: "none", fontWeight: 800 }}>
            Birdies
            {result.birdies.value > 0 && <span style={worth}> · {dollars(result.birdies.value)}{result.birdies.each ? " each" : ""}</span>}
          </div>
          <div style={{ fontWeight: 700, color: result.birdies.leader ? sideColor(result.birdies.leader) : THEME.textMuted, textAlign: "right" }} data-testid="bet-birdies">
            {result.birdies.text}
          </div>
        </div>
      )}

      {pressMsg && (
        <div role="alert" style={{ marginTop: 10, padding: 10, borderRadius: 12, background: "rgba(153,75,62,0.12)", border: "1px solid rgba(153,75,62,0.4)", fontSize: 13 }}>
          {pressMsg}
        </div>
      )}
    </div>
  );
}

function ShareButtons({ id }) {
  const link = quickMatchLink(window.location.origin, id);
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  // if the phone won't let us copy, show the link so it can be copied by hand
  const byHand = () => void window.prompt("Copy this link", link);
  const copy = () => {
    if (!navigator.clipboard) return byHand();
    navigator.clipboard.writeText(link).then(() => setCopied(true), byHand);
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: canShare ? "1fr 1fr" : "1fr", gap: 8, margin: "4px 0 8px" }}>
      <button type="button" style={{ ...styles.bigBtn, background: THEME.surface, minHeight: 52 }} onClick={copy}>
        {copied ? "Copied ✅" : "Copy link"}
      </button>
      {canShare && (
        <button type="button" style={{ ...styles.bigBtn, background: THEME.surface, minHeight: 52 }} onClick={() => navigator.share({ title: "Quick Match", url: link }).catch(() => {})}>
          Share
        </button>
      )}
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
    if (!window.confirm(`${who} presses the ${bet.label} from hole ${bet.canPress.from}?\n\nA new bet${bet.pressValue > 0 ? ` for ${dollars(bet.pressValue)}` : ""} ${runs}.`)) return;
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
        <div style={styles.helpText}>This match doesn't exist any more. Matches delete themselves after 3 days.</div>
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
          Details ↓
        </button>
      </div>
      <QuickScoring id={id} match={shown} result={result} scoring={scoring} startOn={firstHole(shown)} />
      <div ref={betsRef} style={{ scrollMarginTop: 8 }}>
        <Board result={result} onPress={pressBet} onCancelPress={cancelPress} pressMsg={pressMsg} />
      </div>
      <ShareButtons id={id} />
    </>
  );
}
