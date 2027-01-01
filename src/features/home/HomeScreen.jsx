import { useEventDataContext } from "../../hooks/eventDataContext";
import { PlayTodayPanel } from "./PlayTodayPanel";
import { shownHomeView } from "../../lib/homeViews";
import { THEME, styles } from "../../theme";

// The Home screen: a switch between "Play Today" (everyday matches) and the tournament.

export function HomeScreen({ logoSrc, eventName, customLogo, tagline, setTab, onEnterScores, view, onView }) {
  const {
    loadBroadcast,
    playToday,
  } = useEventDataContext();
  const shown = shownHomeView(view, playToday);

  return (
          <div style={styles.homeCard}>
            <div role="group" aria-label="Homepage view" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 16 }}>
              {[
                ["today", playToday.tabName],
                ["tournament", "Tournament"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={shown === key}
                  style={{ ...styles.bigBtn, padding: "10px 8px", fontSize: 15, borderRadius: 12, ...(shown === key ? { background: THEME.bg, border: `1px solid ${THEME.bg}`, color: THEME.chromeText } : { background: "transparent", color: THEME.textMuted }) }}
                  onClick={() => onView(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {shown === "today" ? (
              <PlayTodayPanel playToday={playToday} tournamentLogo={logoSrc} builtInLogo={!customLogo} />
            ) : (
              <>
            <div style={{ textAlign: "center" }}>
              <img
                src={logoSrc}
                alt={`${eventName} logo`}
                style={{
                  width: 210,
                  height: "auto",
                  // A tall uploaded logo shouldn't push the menu off screen.
                  maxHeight: 200,
                  objectFit: "contain",
                  display: "block",
                  margin: "0 auto",
                  // The built-in spool's flag+needle jut out to the right, so
                  // centering its full bounding box makes the spool itself
                  // look left-of-center. Nudge right so the spool's own base
                  // lines up under "The" in the title below. (An uploaded
                  // logo is centered as-is.)
                  transform: customLogo ? "none" : "translateX(22px)",
                }}
              />

              <div style={styles.homeTitle}>
                {(() => {
                  const words = eventName.trim().split(/\s+/).filter(Boolean);
                  const first = words[0] || eventName;
                  const rest = words.slice(1).join(" ");
                  return rest ? (
                    <>
                      {first}
                      <br />
                      {rest}
                    </>
                  ) : (
                    first
                  );
                })()}
              </div>

              {tagline ? <div style={styles.homeSub}>{tagline}</div> : null}

              <div style={styles.homeRule} />
            </div>

            <div style={{ marginTop: 18, display: "grid", gap: 12 }}>
              <button style={styles.bigBtn} onClick={() => setTab("leaderboard")}>
                Leaderboard
              </button>

              <button
                style={styles.bigBtn}
                onClick={async () => {
                  await loadBroadcast();
                  setTab("broadcast");
                }}
              >
                The Broadcast
              </button>

              <button style={styles.bigBtn} onClick={onEnterScores}>
                Enter Scores
              </button>
            </div>

            <div style={{ marginTop: 14, textAlign: "center" }}>
              <button
                style={{ background: "none", border: "none", padding: "6px 12px", font: "inherit", fontSize: 14, color: THEME.textMuted, textDecoration: "underline", cursor: "pointer" }}
                onClick={() => setTab("admin")}
              >
                Admin
              </button>
            </div>

            <div style={{ marginTop: 10, textAlign: "center", fontSize: 12, color: THEME.textMuted }}>
              Manufacturers Golf &amp; CC
            </div>
              </>
            )}
          </div>
  );
}
