// The Enter Scores screen's layout, shared by the tournament and Quick Match: a scorecard that scrolls sideways on top, and
// one player's score buttons for one hole underneath. It only shows what it is given and reports taps. Saving, who is next
// and what Undo restores belong to the screen that uses it (with the rules in lib/scoreEntry.js).

import { useEffect, useRef, useState } from "react";
import { StrokeDots } from "../../components/StrokeMarks";
import { useSwipe } from "../../hooks/useSwipe";
import { cardRows, cellSpan } from "../../lib/scorecardRows";
import { otherScores, scoreButtons, scoreMark, shortInitials, stepHole, UNDO_MS } from "../../lib/scoreEntry";
import { FONT_DISPLAY, PALETTE, THEME, styles } from "../../theme";

const PAPER = "#F7F2E7"; // solid, so holes scrolling behind the names don't show through
const NAME_W = 58;
const HOLE_W = 50;
const DOUBLE_TAP_MS = 350;
const FRONT = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const BACK = FRONT.map((h) => h + 9);

/** A score inside its circle or square (doubled for eagles and for double bogey or worse). */
function ScoreMark({ score, mark, size = 26 }) {
  const round = mark.endsWith("circle") ? "50%" : Math.round(size / 8);
  const line = `${size > 30 ? 1.5 : 1}px solid ${mark === "none" ? "transparent" : "currentColor"}`;
  const double = mark.startsWith("double");
  return (
    <span style={{ display: "inline-grid", placeItems: "center", boxSizing: "border-box", width: size, height: size, border: line, borderRadius: round, padding: 2 }}>
      <span style={{ display: "grid", placeItems: "center", boxSizing: "border-box", width: "100%", height: "100%", border: double ? line : "none", borderRadius: round, lineHeight: 1 }}>{score}</span>
    </span>
  );
}

function Scorecard({ players, pars, hole, entry, scoreOf, strokesOf, sharedOn, onSelect }) {
  const scroller = useRef(null);
  // keep the hole being scored in view, with the one before it showing
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const column = hole - 1 + (hole > 9 ? 1 : 0); // the Out column sits after the 9th
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: Math.max(0, (column - 1) * HOLE_W), behavior: calm ? "auto" : "smooth" });
  }, [hole]);

  const initials = shortInitials(players.map((p) => p.name));
  const inits = new Map(players.map((p, i) => [p.id, initials[i]]));
  const rows = cardRows(players, sharedOn, scoreOf); // one ball between partners shows one score
  const sum = (id, holes) => holes.reduce((n, h) => n + (scoreOf(id, h) ?? 0), 0);
  const parSum = (holes) => holes.reduce((n, h) => n + pars[h - 1], 0);
  const cell = { width: HOLE_W, minWidth: HOLE_W, height: 42, padding: 0, textAlign: "center", borderBottom: `1px solid ${THEME.border}`, position: "relative" };
  const nameCell = { ...cell, width: NAME_W, minWidth: NAME_W, position: "sticky", left: 0, zIndex: 1, background: PAPER, boxShadow: `-2px 0 0 ${PAPER}`, textAlign: "left" };
  const heavy = { borderBottom: `2px solid ${THEME.text}`, height: 36 };
  const plain = { width: "100%", height: "100%", padding: 0, border: 0, background: "none", font: "inherit", color: "inherit", cursor: "pointer", display: "grid", placeItems: "center" };
  const total = { ...cell, fontWeight: 800, background: THEME.surfaceUltraSoft };

  const line = (holeCell, totalCell) => [
    ...FRONT.map(holeCell),
    totalCell("Out", FRONT),
    ...BACK.map(holeCell),
    totalCell("In", BACK),
    totalCell("Total", [...FRONT, ...BACK]),
  ];

  return (
    <div style={{ ...styles.card, background: PAPER, padding: "6px 0 6px 14px", overflow: "hidden" }}>
      <div ref={scroller} data-testid="card-scroller" style={{ overflowX: "auto", overscrollBehaviorX: "contain", paddingBottom: 8 }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", fontSize: 15 }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...nameCell, ...heavy, fontSize: 12 }}>HOLE</th>
              {line(
                (h) => (
                  <th key={h} scope="col" style={{ ...cell, ...heavy, fontWeight: h === hole ? 900 : 600 }}>
                    <button type="button" style={plain} aria-label={`Go to hole ${h}`} onClick={() => onSelect(h, null)}>{h}</button>
                  </th>
                ),
                (label) => <th key={label} scope="col" style={{ ...total, ...heavy, fontSize: 12 }}>{label}</th>
              )}
            </tr>
          </thead>
          <tbody>
            <tr style={{ color: THEME.textMuted }}>
              <th scope="row" style={{ ...nameCell, ...heavy, fontSize: 12, fontWeight: 500 }}>PAR</th>
              {line(
                (h) => <td key={h} style={{ ...cell, ...heavy }}>{pars[h - 1]}</td>,
                (label, holes) => <td key={label} style={{ ...total, ...heavy, fontWeight: 600 }}>{parSum(holes)}</td>
              )}
            </tr>
            {rows.map((row, i) => {
              const p = row.players[0];
              const names = row.players.map((x) => x.name).join(" / ");
              // a heavier line after each team, so partners read as a pair
              const last = (span) => {
                const next = rows[i + span];
                return row.team && next && next.team !== row.team ? { borderBottom: `2px solid ${THEME.borderStrong}` } : null;
              };
              return (
                <tr key={p.id}>
                  <th scope="row" aria-label={names} title={names} style={{ ...nameCell, ...last(1) }}>
                    <span style={{ display: "grid", placeItems: "center", alignContent: "center", width: 36, minHeight: 36, padding: row.players.length > 1 ? "3px 0" : 0, borderRadius: row.players.length > 1 ? 18 : "50%", background: THEME.btn, color: p.color || THEME.textMuted, fontSize: 12, fontWeight: 800, lineHeight: 1.25 }}>
                      {row.players.map((x) => <span key={x.id}>{inits.get(x.id)}</span>)}
                    </span>
                  </th>
                  {line(
                    (h) => {
                      const span = cellSpan(rows, i, [h], sharedOn, scoreOf);
                      if (span === 0) return null; // the partner above shows this hole's one score
                      const s = scoreOf(p.id, h);
                      const on = h === hole && !!entry?.players.some((x) => x.id === p.id);
                      const who = span > 1 ? rows.slice(i, i + span).map((r) => r.players[0].name).join(" / ") : names;
                      return (
                        <td key={h} rowSpan={span} data-testid={`cell-${p.id}-${h}`} data-on={on || undefined} style={{ ...cell, ...last(span), height: 42 * span, background: on ? THEME.btnStrong : undefined }}>
                          <button type="button" style={{ ...plain, height: 40 * span }} aria-label={`${who}, hole ${h}: ${s ?? "no score"}`} aria-current={on || undefined} onClick={() => onSelect(h, p.id)}>
                            {s != null ? <ScoreMark score={s} mark={scoreMark(s, pars[h - 1])} /> : null}
                          </button>
                          <span style={{ position: "absolute", top: 3, right: 4, lineHeight: 0, pointerEvents: "none" }}>
                            <StrokeDots n={strokesOf(p.id, h)} size={5} />
                          </span>
                        </td>
                      );
                    },
                    (label, holes) => {
                      const span = cellSpan(rows, i, holes, sharedOn, scoreOf);
                      return span === 0 ? null : <td key={label} rowSpan={span} data-testid={`${label}-${p.id}`} style={{ ...total, ...last(span), height: 42 * span }}>{sum(p.id, holes) || ""}</td>;
                    }
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 *   players      the scorecard's rows: [{ id, name, color? }]
 *   order        the holes in playing order;  pars / strokeIndex: 18 numbers each
 *   hole, entry  what is being scored now; entry: { key, players: [{ id, name }] }
 *   scoreOf(id, hole) -> number | null      strokesOf(id, hole) -> dots to show
 *   sharedOn(id, hole) -> the ids playing one ball with them on that hole (shown as one score)
 *   yards        the yardage to show for this hole, or null to leave it out
 *   holeNote     a word after the hole number ("Lower"), or ""
 *   nameNote     a word after the player's name ("Handicap 8"), or ""
 *   maxScore     the highest score "Other" offers;  allowNoScore: "Other" also offers "No score"
 *   undo         { id, text } while the last score can be undone, else null
 *   done         every score of the round is in
 * Reports: onSelect(hole, playerId | null), onScore(entry, score | null), onUndo(), onUndoGone().
 * children go under the buttons (drink buttons, a "not saved" message).
 */
export function ScoreSheet({ players, order, pars, strokeIndex, hole, entry, scoreOf, strokesOf, sharedOn = (id) => [id], yards = null, holeNote = "", nameNote = "", maxScore = 20, allowNoScore = false, undo = null, done = false, onSelect, onScore, onUndo, onUndoGone, children }) {
  const here = `${hole}|${entry?.key}`;
  const [otherAt, setOtherAt] = useState(null); // "Other" is open for this hole and player only, so moving on closes it
  const otherOpen = otherAt === here;
  const locked = useRef(false); // just after a tap

  // Open with the score buttons on screen, whatever sits above them, so nobody has to scroll before the first tap.
  const buttonsEnd = useRef(null);
  useEffect(() => {
    buttonsEnd.current?.scrollIntoView({ block: "end" }); // braces matter: newer browsers return a promise, which React would take for a cleanup
  }, []);

  const undoId = undo?.id;
  const gone = useRef(onUndoGone);
  useEffect(() => {
    gone.current = onUndoGone;
  });
  useEffect(() => {
    if (undoId == null) return undefined;
    const t = setTimeout(() => gone.current?.(), UNDO_MS);
    return () => clearTimeout(t);
  }, [undoId]);

  const par = pars[hole - 1];
  const buttons = scoreButtons(par);
  const current = entry ? scoreOf(entry.players[0].id, hole) : null;
  const isOther = current != null && !buttons.some((b) => b.score === current);
  const prev = stepHole(order, hole, "prev");
  const next = stepHole(order, hole, "next");
  const swipe = useSwipe((dir) => {
    const to = dir === "next" ? next : prev;
    if (to != null) onSelect(to, null);
  });

  // The screen moves to the next player at once, so a double tap must not score them too.
  const tap = (score) => {
    if (locked.current) return;
    locked.current = true;
    setTimeout(() => {
      locked.current = false;
    }, DOUBLE_TAP_MS);
    setOtherAt(null);
    onScore(entry, score);
  };

  const key = (on) => ({
    minWidth: 0,
    minHeight: 84,
    padding: "8px 2px",
    borderRadius: 16,
    border: `1px solid ${on ? THEME.accent : THEME.border}`,
    background: on ? THEME.btnStrong : PALETTE.white,
    color: THEME.text,
    font: "inherit",
    cursor: "pointer",
    display: "grid",
    placeItems: "center",
    alignContent: "center",
    gap: 5,
  });
  const small = { ...key(false), minHeight: 48, fontSize: 18, fontWeight: 700, padding: 0 };
  const word = { fontSize: "clamp(8.5px, 2.7vw, 10.5px)", fontWeight: 800, lineHeight: 1.15, textTransform: "uppercase", textAlign: "center" };
  const arrow = (to) => ({ ...small, width: 48, height: 48, fontSize: 22, opacity: to == null ? 0.35 : 1, cursor: to == null ? "default" : "pointer" });
  const facts = [`Par ${par}`, yards != null ? `${yards} yds` : null, `S.I. ${strokeIndex[hole - 1]}`].filter(Boolean);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
      <Scorecard players={players} pars={pars} hole={hole} entry={entry} scoreOf={scoreOf} strokesOf={strokesOf} sharedOn={sharedOn} onSelect={onSelect} />

      <div {...swipe} data-testid="score-sheet" style={{ ...styles.card, borderRadius: 26, padding: "14px 12px", touchAction: "pan-y pinch-zoom" }}>
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12 }}>
          <button type="button" aria-label="Previous hole" disabled={prev == null} style={arrow(prev)} onClick={() => onSelect(prev, null)}>←</button>
          <div data-testid="hole" aria-label={`Hole ${hole}${holeNote ? ` (${holeNote})` : ""}`} style={{ minWidth: 64, height: 64, padding: "0 10px", boxSizing: "border-box", borderRadius: 18, background: PALETTE.white, border: `1px solid ${THEME.border}`, display: "grid", placeItems: "center", alignContent: "center" }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: holeNote ? 28 : 36, fontWeight: 700, lineHeight: 1 }}>{hole}</span>
            {holeNote ? <span style={{ fontSize: 11, fontWeight: 700, color: THEME.textMuted }}>{holeNote}</span> : null}
          </div>
          <button type="button" aria-label="Next hole" disabled={next == null} style={arrow(next)} onClick={() => onSelect(next, null)}>→</button>
        </div>

        <div data-testid="facts" style={{ display: "flex", justifyContent: "center", marginTop: 10, fontSize: 14, color: THEME.textMuted }}>
          {facts.map((f, i) => (
            <span key={f} style={{ padding: "0 12px", borderLeft: i ? `1px solid ${THEME.borderStrong}` : "none" }}>{f}</span>
          ))}
        </div>

        {done ? <div role="status" style={{ marginTop: 10, textAlign: "center", fontWeight: 800 }}>All 18 holes entered ✅ Tap any score above to fix it.</div> : null}

        {entry ? (
          <>
            <div aria-live="polite" data-testid="scoring" style={{ marginTop: 8, textAlign: "center", overflowWrap: "anywhere" }}>
              <span style={{ fontSize: 20, fontWeight: 700 }}>{entry.players.map((p) => p.name).join(" / ")}</span>
              {nameNote ? <span style={{ fontSize: 13, color: THEME.textMuted }}> {nameNote}</span> : null}{" "}
              <StrokeDots n={strokesOf(entry.players[0].id, hole)} size={8} />
            </div>

            {otherOpen ? (
              <div style={{ marginTop: 12 }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 8 }}>
                  {otherScores(par, maxScore).map((n) => (
                    <button key={n} type="button" aria-label={`Score ${n}`} aria-pressed={current === n} style={{ ...small, ...(current === n ? { background: THEME.btnStrong } : null) }} onClick={() => tap(n)}>{n}</button>
                  ))}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: allowNoScore ? "1fr 1fr" : "1fr", gap: 8, marginTop: 8 }}>
                  {allowNoScore ? <button type="button" style={{ ...small, fontSize: 14 }} onClick={() => tap(null)}>No score</button> : null}
                  <button type="button" style={{ ...small, fontSize: 14 }} onClick={() => setOtherAt(null)}>Back</button>
                </div>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8, marginTop: 12 }}>
                {buttons.map((b) => (
                  <button key={b.key} type="button" aria-label={`${b.label}, ${b.score}`} aria-pressed={current === b.score} style={key(current === b.score)} onClick={() => tap(b.score)}>
                    <span style={{ fontSize: 21, fontWeight: 600 }}><ScoreMark score={b.score} mark={b.mark} size={40} /></span>
                    <span style={word}>{b.label}</span>
                  </button>
                ))}
                <button type="button" aria-label={isOther ? `Other, ${current}` : "Other score"} aria-pressed={isOther} style={key(isOther)} onClick={() => setOtherAt(here)}>
                  {isOther ? <span style={{ fontSize: 21, fontWeight: 600 }}>{current}</span> : null}
                  <span style={word}>Other</span>
                </button>
              </div>
            )}
          </>
        ) : null}

        {/* always the same height, so the buttons don't jump when the message comes and goes */}
        <div ref={buttonsEnd} role="status" style={{ minHeight: 48, marginTop: 10, scrollMarginBottom: 14 }}>
          {undo ? (
            <div data-testid="undo" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, minHeight: 48, padding: "0 6px 0 14px", borderRadius: 14, background: PALETTE.nightFairway, color: THEME.chromeText, fontSize: 14 }}>
              <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{undo.text}</span>
              <button type="button" style={{ flex: "none", minHeight: 44, padding: "0 12px", border: 0, background: "none", color: PALETTE.teeSand, font: "inherit", fontWeight: 800, cursor: "pointer" }} onClick={onUndo}>Undo</button>
            </div>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}
