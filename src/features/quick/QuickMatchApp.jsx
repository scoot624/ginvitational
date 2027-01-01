// Quick Match: an everyday match for a few friends (Nassau first), separate from the tournament.
// It has its own page ("/?quick" for the start screen, "/?qm=<match id>" for a match) and does not load or show any
// tournament data, so a Tuesday match never appears on the Ginvitational leaderboard or Broadcast.

import { useCallback, useEffect, useRef, useState } from "react";
import { PLAY_TODAY_DEFAULTS, loadCachedPlayToday, readPlayToday, saveCachedPlayToday, saveHomeView } from "../../lib/homeViews";
import { supabase } from "../../lib/supabase";
import { QuickMatchGame } from "./QuickMatchGame";
import { NewQuickMatch } from "./NewQuickMatch";
import { sendQuickScores } from "./sendQuickScores";
import { readQuickPending, writeQuickPending } from "../scoring/pendingScores";
import { useScoreQueue } from "../../hooks/useScoreQueue";
import { matchIdFromSearch } from "../../lib/quickLinks";
import { clearCurrentMatch } from "../../lib/quickStore";
import { setSessionAway } from "../../lib/sessionStore";
import { THEME, styles } from "../../theme";

export default function QuickMatchApp() {
  const [matchId, setMatchId] = useState(() => matchIdFromSearch(window.location.search));

  // Scores tapped on this phone. Kept here, not in the match, so they still go up after leaving it.
  const onSaved = useRef(null); // the open match, which shows what the database answered
  const listen = useCallback((fn) => {
    onSaved.current = fn;
  }, []);
  const scoring = useScoreQueue({ read: readQuickPending, write: writeQuickPending, send: (items) => sendQuickScores(items, (id, scores) => onSaved.current?.(id, scores)) });

  // Only the Play Today wording is asked for; no tournament data is loaded here.
  const [playToday, setPlayToday] = useState(() => readPlayToday(loadCachedPlayToday()));
  useEffect(() => {
    supabase
      .from("app_settings")
      .select("play_today")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return; // keeps what this phone saw last, or the defaults
        saveCachedPlayToday(data?.play_today ?? null);
        setPlayToday(readPlayToday(data?.play_today));
      });
  }, []);

  // Playing a quick match is leaving the tournament's Enter Scores: the app won't jump back into it.
  useEffect(() => {
    setSessionAway(true);
  }, []);

  useEffect(() => {
    document.title = "Quick Match";
    const onPop = () => {
      const id = matchIdFromSearch(window.location.search);
      if (!id) clearCurrentMatch(); // Back out of a match is leaving it
      setMatchId(id);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const open = (id) => {
    window.history.pushState({}, "", `/?qm=${id}`);
    setMatchId(id);
    window.scrollTo(0, 0);
  };
  const home = () => {
    clearCurrentMatch();
    window.history.pushState({}, "", "/?quick=1");
    setMatchId(null);
    window.scrollTo(0, 0);
  };

  return (
    <div style={styles.page}>
      <div style={{ ...styles.shell, maxWidth: 560 }}>
        <div style={{ ...styles.headerRow, marginBottom: 4 }}>
          <div>
            <div style={{ ...styles.brandTitle, fontSize: 30 }}>Quick Match</div>
            <div style={styles.brandSub}>{playToday.heading === PLAY_TODAY_DEFAULTS.heading ? `${playToday.heading} ${playToday.subheading}` : `${playToday.heading} · ${playToday.subheading}`}</div>
          </div>
          <a
            href="/"
            onClick={() => {
              clearCurrentMatch();
              saveHomeView("today", playToday.switchedAt);
            }} style={{ ...styles.navBtn, textDecoration: "none", fontSize: 13 }}>
            ‹ Home
          </a>
        </div>

        {matchId ? <QuickMatchGame key={matchId} id={matchId} onHome={home} scoring={scoring} listen={listen} /> : <NewQuickMatch onStarted={open} onOpen={open} />}

        <div style={{ textAlign: "center", fontSize: 12, color: THEME.chromeTextMuted, padding: "4px 0 12px" }}>
          Matches are private to their link and delete themselves after 3 days.
        </div>
      </div>
    </div>
  );
}
