import { useState } from "react";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { playTodayToSave } from "../../lib/homeViews";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { styles } from "../../theme";

// Top of Admin: one button that makes Tournament the homepage for everyone (tournament week), and puts it back after.

export function HomeDefaultSwitch({ adminOn }) {
  const { playToday, playTodayReady, loadPlayToday } = useEventDataContext();
  const [msg, setMsg] = useState("");
  const isTournament = playToday.opensFirst === "tournament";
  const nameOf = (view) => (view === "tournament" ? "Tournament" : playToday.tabName);
  const next = isTournament ? "today" : "tournament";

  async function flip() {
    if (!adminOn) return alert("Admin only.");
    if (!confirm(`Make ${nameOf(next)} the homepage for everyone?`)) return;
    setMsg("Saving…");
    const { error } = await supabase
      .from("app_settings")
      .update({ play_today: playTodayToSave({ ...playToday, opensFirst: next, switchedAt: Date.now() }), updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) {
      console.error(error);
      setMsg(`Error saving: ${errToText(error)}`);
      return;
    }
    await loadPlayToday();
    setMsg("Done ✅ Phones change the next time they open the app.");
  }

  return (
    <div style={styles.subCard}>
      <div style={{ ...styles.subTitle, marginBottom: 4 }}>Homepage opens on: {nameOf(playToday.opensFirst)}</div>
      {playTodayReady ? (
        <>
          <div style={styles.helpText}>Everyone can still tap the other tab. Push this again to switch back.</div>
          <button style={{ ...styles.bigBtn, marginTop: 10 }} onClick={flip}>
            Switch everyone to {nameOf(next)}
          </button>
        </>
      ) : (
        <div style={styles.helpText}>To switch this, first run the one-time setup shown under “Play Today page” below.</div>
      )}
      {msg ? <div style={styles.helpText}>{msg}</div> : null}
    </div>
  );
}
