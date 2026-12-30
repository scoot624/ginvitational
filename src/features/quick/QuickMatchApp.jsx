// Quick Match: an everyday match for a few friends (Nassau first), separate from the tournament.
// It has its own page ("/?quick" for the start screen, "/?qm=<match id>" for a match) and does not load or show any
// tournament data, so a Tuesday match never appears on the Ginvitational leaderboard or Broadcast.

import { useEffect, useState } from "react";
import { QuickMatchGame } from "./QuickMatchGame";
import { NewQuickMatch } from "./NewQuickMatch";
import { matchIdFromSearch } from "../../lib/quickLinks";
import { THEME, styles } from "../../theme";

export default function QuickMatchApp() {
  const [matchId, setMatchId] = useState(() => matchIdFromSearch(window.location.search));

  useEffect(() => {
    document.title = "Quick Match";
    const onPop = () => setMatchId(matchIdFromSearch(window.location.search));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const open = (id) => {
    window.history.pushState({}, "", `/?qm=${id}`);
    setMatchId(id);
    window.scrollTo(0, 0);
  };
  const home = () => {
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
            <div style={styles.brandSub}>Manufacturers Golf &amp; CC</div>
          </div>
          <a href="/" style={{ ...styles.navBtn, textDecoration: "none", fontSize: 13 }}>
            The Ginvitational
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
