import { useEffect, useState } from "react";
import { AdminSection } from "../../components/AdminSection";
import { PlayTodaySetupNotice } from "../../components/SetupNotices";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { fileToLogoDataUrl } from "../../lib/branding";
import { PLAY_TODAY_DEFAULTS, PLAY_TODAY_LIMITS, playTodayToSave } from "../../lib/homeViews";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { styles } from "../../theme";

// Admin → Play Today page: the name, wording and logo of the everyday side of the homepage.

const FIELDS = [
  ["tabName", "Tab name"],
  ["heading", "Heading"],
  ["subheading", "Line underneath"],
  ["footnote", "Line at the bottom"],
];

// what to show in the boxes: blank where the default is in use
const toDraft = (p) => ({
  tabName: p.tabName === PLAY_TODAY_DEFAULTS.tabName ? "" : p.tabName,
  heading: p.heading === PLAY_TODAY_DEFAULTS.heading ? "" : p.heading,
  subheading: p.subheading === PLAY_TODAY_DEFAULTS.subheading ? "" : p.subheading,
  footnote: p.footnote === PLAY_TODAY_DEFAULTS.footnote ? "" : p.footnote,
  logo: p.logo,
});

export function PlayTodaySection({ adminOn, openAdminSection, setOpenAdminSection, logoSrc }) {
  const { playToday, playTodayReady, loadPlayToday } = useEventDataContext();
  const [draft, setDraft] = useState(() => toDraft(playToday));
  const [msg, setMsg] = useState("");

  const savedKey = JSON.stringify(playToday);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(toDraft(playToday)), [savedKey]);

  const set = (k, v) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setMsg("");
  };

  async function pickLogo(file) {
    if (!file) return;
    setMsg("Processing…");
    try {
      const logo = await fileToLogoDataUrl(file);
      setDraft((d) => ({ ...d, logo }));
      setMsg("Click Save to use this logo.");
    } catch (e) {
      setMsg(e.message || "Couldn't use that image.");
    }
  }

  async function save() {
    if (!adminOn) return alert("Admin only.");
    setMsg("Saving…");
    const { error } = await supabase
      .from("app_settings")
      .update({ play_today: playTodayToSave({ ...draft, opensFirst: playToday.opensFirst, switchedAt: playToday.switchedAt }), updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) {
      console.error(error);
      setMsg(`Error saving: ${errToText(error)}`);
      return;
    }
    await loadPlayToday();
    setMsg("Saved ✅");
  }

  return (
    <AdminSection
      title="Play Today page"
      subtitle={`${playToday.tabName} · ${playToday.heading}`}
      open={openAdminSection === "playToday"}
      onToggle={() => setOpenAdminSection((k) => (k === "playToday" ? null : "playToday"))}
    >
      <div style={styles.helpText}>The everyday side of the homepage. Leave a box blank to use the wording shown in grey.</div>

      {!playTodayReady ? (
        <PlayTodaySetupNotice />
      ) : (
        <div style={{ marginTop: 12, display: "grid", gap: 12 }}>
          {FIELDS.map(([key, label]) => (
            <label key={key} style={{ display: "grid", gap: 4 }}>
              <span style={styles.label}>{label}</span>
              <input style={styles.input} value={draft[key]} maxLength={PLAY_TODAY_LIMITS[key]} placeholder={PLAY_TODAY_DEFAULTS[key]} onChange={(e) => set(key, e.target.value)} />
            </label>
          ))}

          <div style={{ display: "grid", gap: 8 }}>
            <span style={styles.label}>Logo</span>
            <img src={draft.logo || logoSrc} alt="Play Today logo" style={{ maxWidth: 140, maxHeight: 110, objectFit: "contain" }} />
            <span style={styles.helpText}>{draft.logo ? "Its own logo." : "Same as the tournament logo. Upload a file to use a different one here."}</span>
            <input
              type="file"
              aria-label="Play Today logo file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => {
                pickLogo(e.target.files?.[0] || null);
                e.target.value = "";
              }}
            />
            {draft.logo ? (
              <button style={{ ...styles.smallBtn, justifySelf: "start" }} onClick={() => set("logo", null)}>
                Use the tournament logo
              </button>
            ) : null}
          </div>

          <button style={{ ...styles.bigBtn, justifySelf: "start" }} onClick={save}>
            Save
          </button>
          {msg ? <div style={styles.helpText}>{msg}</div> : null}
        </div>
      )}
    </AdminSection>
  );
}
