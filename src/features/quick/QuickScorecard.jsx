// The Quick Match scorecard: what everyone shot on every hole, with Out / In / Total.

import { WithStrokes } from "../../components/StrokeMarks";
import { PARS, QUICK_MATCH_18TH } from "../../lib/course";
import { quickTotals } from "../../lib/quickScorecard";
import { SIDE_COLOR } from "../match/sideColor";
import { THEME, styles } from "../../theme";

const NINES = [
  { key: "out", label: "Out", holes: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
  { key: "in", label: "In", holes: [10, 11, 12, 13, 14, 15, 16, 17, 18] },
];
const cell = { padding: "6px 0", textAlign: "center", fontSize: 13, borderBottom: `1px solid ${THEME.border}` };
const nameCell = { ...cell, textAlign: "left", paddingRight: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const toParText = (n) => (n === 0 ? "E" : n > 0 ? `+${n}` : String(n));

export function QuickScorecard({ match, result }) {
  const players = [...result.sideA, ...result.sideB].map((p) => {
    const scores = match.scores?.[String(p.index)] || {};
    return { ...p, side: match.players[p.index].side, scores, totals: quickTotals(scores, PARS) };
  });
  return (
    <div style={styles.card} data-testid="quick-scorecard">
      <div style={styles.cardTitle}>Scorecard</div>
      <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
        {players.map((p) => (
          <div key={p.index} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <b style={{ color: SIDE_COLOR[p.side], minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</b>
            <span data-testid={`total-${p.index}`} style={{ flex: "none" }}>
              {p.totals.played === 0 ? (
                "No scores yet"
              ) : (
                <>
                  <b>{p.totals.total}</b> ({toParText(p.totals.toPar)}){p.totals.played < 18 ? ` thru ${p.totals.played}` : ""}
                </>
              )}
            </span>
          </div>
        ))}
      </div>
      {NINES.map((nine) => (
        <table key={nine.key} style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", marginTop: 14 }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...nameCell, width: "23%", fontSize: 12 }}>Hole</th>
              {nine.holes.map((h) => (
                <th key={h} scope="col" style={{ ...cell, fontSize: 12 }}>{h}</th>
              ))}
              <th scope="col" style={{ ...cell, width: "10%", fontSize: 12 }}>{nine.label}</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ color: THEME.textMuted }}>
              <th scope="row" style={{ ...nameCell, fontWeight: 500 }}>Par</th>
              {nine.holes.map((h) => (
                <td key={h} style={cell}>{PARS[h - 1]}</td>
              ))}
              <td style={cell}>{nine.holes.reduce((n, h) => n + PARS[h - 1], 0)}</td>
            </tr>
            {players.map((p) => (
              <tr key={p.index}>
                <th scope="row" title={p.name} style={{ ...nameCell, color: SIDE_COLOR[p.side] }}>{p.name}</th>
                {nine.holes.map((h) => {
                  const s = p.scores[String(h)];
                  const birdie = s != null && s < PARS[h - 1];
                  return (
                    <td key={h} style={{ ...cell, fontWeight: 600 }}>
                      <WithStrokes n={result.strokes[h - 1][p.index]}>
                        {birdie ? <span style={{ display: "inline-block", minWidth: 18, lineHeight: "18px", borderRadius: "50%", boxShadow: `0 0 0 1px ${THEME.text}`, fontWeight: 900 }}>{s}</span> : s ?? ""}
                      </WithStrokes>
                    </td>
                  );
                })}
                <td style={{ ...cell, fontWeight: 900 }}>{p.totals[nine.key] || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      <div style={styles.helpText}>
        Hole 18 is the {QUICK_MATCH_18TH}. Actual scores, before handicap. A circle is a birdie or better.{match.config.handicapMode === "gross" ? "" : " A dot is a handicap stroke."}
      </div>
    </div>
  );
}
