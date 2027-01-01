import { AdminSection } from "../../components/AdminSection";
import { Hole18SetupNotice } from "../../components/SetupNotices";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { listLabel, settingDefault, settingFor } from "../../lib/settingsRegistry";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { styles } from "../../theme";
import { SettingRadios } from "./SettingControl";

const HOLE_18 = settingFor("hole18");

// Admin → 18th hole: which green the tournament plays, Upper (par 5) or Lower (par 4).

export function Hole18Section({ adminOn, openAdminSection, setOpenAdminSection }) {
  const { appSettings, loadAppSettings } = useEventDataContext();
  const ready = "hole18" in appSettings; // false until the one-time database change has been run

  async function save(next) {
    if (!adminOn) return alert("Admin only.");
    const { error } = await supabase.from("app_settings").update({ hole18: next, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) {
      console.error(error);
      alert(`Error updating setting: ${errToText(error)}`);
      return;
    }
    await loadAppSettings();
  }

  return (
    <AdminSection
      title={HOLE_18.label}
      subtitle={listLabel("hole18", appSettings.hole18)}
      open={openAdminSection === "hole18"}
      onToggle={() => setOpenAdminSection((k) => (k === "hole18" ? null : "hole18"))}
    >
      {ready ? (
        <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
          <SettingRadios setting={HOLE_18} name="hole18" value={appSettings.hole18 || settingDefault("hole18")} onChange={save} />
        </div>
      ) : (
        <Hole18SetupNotice />
      )}
      <div style={styles.helpText}>{HOLE_18.note}</div>
    </AdminSection>
  );
}
