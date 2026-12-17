import { AdminSection } from "../../components/AdminSection";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { listLabel, settingDefault, settingFor } from "../../lib/settingsRegistry";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { styles } from "../../theme";
import { SettingRadios } from "./SettingControl";

const BASIS = settingFor("handicapBasis");

// Admin → Handicap Basis: course handicaps as entered, or relative to the lowest in the field.

export function HandicapBasisSection({ adminOn, openAdminSection, setOpenAdminSection }) {
  const {
    appSettings,
    loadAppSettings,
  } = useEventDataContext();

  // 'course': everyone's own handicap, as entered.
  // 'field_relative': everyone's handicap minus the lowest handicap among
  // every player imported for the event, so the best player in the field
  // plays to scratch. Affects the Leaderboard, print scorecards, and the
  // scorecard popup — see `fieldOffset` below.
  async function setHandicapBasis(next) {
    if (!adminOn) return alert("Admin only.");
    const { error } = await supabase
      .from("app_settings")
      .update({ handicap_basis: next, updated_at: new Date().toISOString() })
      .eq("id", 1);

    if (error) {
      console.error(error);
      alert(`Error updating setting: ${errToText(error)}`);
      return;
    }
    await loadAppSettings();
  }

  return (
          <AdminSection
            title={BASIS.label}
            subtitle={listLabel("handicapBasis", appSettings.handicap_basis)}
            open={openAdminSection === "handicapBasis"}
            onToggle={() => setOpenAdminSection((k) => (k === "handicapBasis" ? null : "handicapBasis"))}
          >
            <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
              <SettingRadios
                setting={BASIS}
                name="handicapBasis"
                value={appSettings.handicap_basis || settingDefault("handicapBasis")}
                onChange={setHandicapBasis}
              />
            </div>

            <div style={styles.helpText}>{BASIS.note}</div>
          </AdminSection>
  );
}
