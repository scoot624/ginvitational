import { useState } from "react";
import { loadRecentMatches, QUICK_CURRENT_MAX_MS } from "../../lib/quickStore";
import { THEME, styles } from "../../theme";

// The "Play Today" side of the homepage: start a match, or get back to one this phone has been in.

const openMatch = (id) => window.location.assign(`/?qm=${id}`);
const dayLabel = (at, now) => {
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
};

// Its logo is the tournament's unless Admin has uploaded a different one for this side.
export function PlayTodayPanel({ playToday, tournamentLogo, builtInLogo }) {
  const [{ now, recent }] = useState(() => ({ now: Date.now(), recent: loadRecentMatches() })); // read once per visit
  const latest = recent[0] && now - recent[0].at < QUICK_CURRENT_MAX_MS ? recent[0] : null;
  const older = latest ? recent.slice(1) : recent;

  return (
    <>
      <div style={{ textAlign: "center" }}>
        <img
          src={playToday.logo || tournamentLogo}
          alt={`${playToday.heading} logo`}
          // same size and, for the built-in spool, the same nudge as the Tournament side, so switching tabs doesn't jump
          style={{ width: 210, height: "auto", maxHeight: 200, objectFit: "contain", display: "block", margin: "0 auto", transform: !playToday.logo && builtInLogo ? "translateX(22px)" : "none" }}
        />
        <div style={styles.homeTitle}>{playToday.heading}</div>
        <div style={styles.homeSub}>{playToday.subheading}</div>
        <div style={styles.homeRule} />
      </div>

      <div style={{ marginTop: 18, display: "grid", gap: 12 }}>
        {latest ? (
          <button style={{ ...styles.bigBtn, display: "grid", gap: 4 }} onClick={() => openMatch(latest.id)}>
            <span>Continue your match</span>
            <span style={{ fontSize: 13, fontWeight: 400, color: THEME.textMuted }}>{latest.title}</span>
          </button>
        ) : null}
        <button style={styles.bigBtn} onClick={() => window.location.assign("/?quick=1")}>
          Start a match
        </button>
      </div>

      {older.length ? (
        <div style={{ marginTop: 18 }}>
          <div style={{ ...styles.label, marginBottom: 4 }}>Recent matches</div>
          {older.slice(0, 5).map((m) => (
            <button
              key={m.id}
              onClick={() => openMatch(m.id)}
              style={{ display: "flex", justifyContent: "space-between", gap: 10, width: "100%", background: "none", border: "none", borderTop: `1px solid ${THEME.border}`, borderRadius: 0, padding: "12px 0", font: "inherit", color: THEME.text, textAlign: "left", cursor: "pointer" }}
            >
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.title}</span>
              <span style={{ color: THEME.textMuted, fontSize: 13, flexShrink: 0 }}>{dayLabel(m.at, now)}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div style={{ marginTop: 14, textAlign: "center", fontSize: 12, color: THEME.textMuted }}>
        Everyday matches with friends, not part of the tournament
      </div>
    </>
  );
}
