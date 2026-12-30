// Quick Match: an everyday match for a few friends (Nassau first), separate from the tournament.
// It has its own page ("/?quick" for the start screen, "/?qm=<match id>" for a match) and does not load or show any
// tournament data, so a Tuesday match never appears on the Ginvitational leaderboard or Broadcast.

import { useEffect, useState } from "react";
import { PLAY_TODAY_DEFAULTS, loadCachedPlayToday, readPlayToday, saveCachedPlayToday, saveHomeView } from "../../lib/homeViews";
import { supabase } from "../../lib/supabase";
import { QuickMatchGame } from "./QuickMatchGame";
import { NewQuickMatch } from "./NewQuickMatch";
import { matchIdFromSearch } from "../../lib/quickLinks";
import { clearCurrentMatch } from "../../lib/quickStore";
import { THEME, styles } from "../../theme";

export default function QuickMatchApp() {
  const [matchId, setMatchId] = useState(() => matchIdFromSearch(window.location.search));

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
            ‹ {playToday.tabName}
          </a>
        </div>

        {matchId ? <QuickMatchGame id={matchId} onHome={home} /> : <NewQuickMatch onStarted={open} onOpen={open} />}

        <div style={{ textAlign: "center", fontSize: 12, color: THEME.chromeTextMuted, padding: "4px 0 12px" }}>
          Matches are private to their link and delete themselves after 3 days.
        </div>
      </div>
    </div>
  );
}
