// Admin → Drinking Mode: turn it on for the event, pick Minimum Drinks or Stroke Credit, and set its numbers.

import { useEffect, useState } from "react";
import { AdminSection } from "../../components/AdminSection";
import { DrinkingSetupNotice } from "../../components/SetupNotices";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { DRINKING_DEFAULTS, describeDrinking, normalizeDrinking } from "../../lib/drinks";
import { listChoices, settingFor } from "../../lib/settingsRegistry";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { THEME, styles } from "../../theme";
import { SettingCheckbox, SettingNumber } from "./SettingControl";

const ENABLED = settingFor("drinkingEnabled");
const MIN_DRINKS = settingFor("minDrinks");
const CREDIT_PER_DRINK = settingFor("creditPerDrink");
const MAX_DRINKS = settingFor("maxDrinks");

export function DrinkingModeSection({ adminOn, openAdminSection, setOpenAdminSection }) {
  const { drinking, drinkingSaved, drinkingReady, loadAppSettings } = useEventDataContext();

  // Typed values stay as text while editing; they are tidied into whole numbers on save.
  const [enabled, setEnabled] = useState(DRINKING_DEFAULTS.enabled);
  const [variant, setVariant] = useState(DRINKING_DEFAULTS.variant);
  const [minDrinks, setMinDrinks] = useState(String(DRINKING_DEFAULTS.minDrinks));
  const [creditPerDrink, setCreditPerDrink] = useState(String(DRINKING_DEFAULTS.creditPerDrink));
  const [maxDrinks, setMaxDrinks] = useState(String(DRINKING_DEFAULTS.maxDrinks));
  const [msg, setMsg] = useState("");

  // Keep the form in step with what is saved (on load, and after a save).
  useEffect(() => {
    setEnabled(drinkingSaved.enabled);
    setVariant(drinkingSaved.variant);
    setMinDrinks(String(drinkingSaved.minDrinks));
    setCreditPerDrink(String(drinkingSaved.creditPerDrink));
    setMaxDrinks(String(drinkingSaved.maxDrinks));
  }, [drinkingSaved]);

  async function save() {
    if (!adminOn) return alert("Admin only.");
    const next = normalizeDrinking({ enabled, variant, minDrinks, creditPerDrink, maxDrinks });
    setMsg("Saving…");
    const { error } = await supabase
      .from("app_settings")
      .update({ drinking: next, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) {
      console.error(error);
      setMsg(`Error saving: ${errToText(error)}`);
      return;
    }
    await loadAppSettings();
    setMsg("Saved ✅");
  }

  const field = { ...styles.input, fontSize: 16, minHeight: 46, boxSizing: "border-box", width: "100%" };
  const choice = (key, title, text) => (
    <label
      key={key}
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        padding: "10px 12px",
        borderRadius: 12,
        border: `2px solid ${variant === key ? THEME.accent : THEME.border}`,
        cursor: "pointer",
      }}
    >
      <input
        type="radio"
        name="drinking-variant"
        style={{ width: 22, height: 22, flex: "none", marginTop: 2 }}
        checked={variant === key}
        onChange={() => {
          setVariant(key);
          setMsg("");
        }}
      />
      <span>
        <span style={{ fontWeight: 800, display: "block" }}>{title}</span>
        <span style={{ fontSize: 12, color: THEME.textMuted }}>{text}</span>
      </span>
    </label>
  );

  return (
    <AdminSection
      title="Drinking Mode"
      subtitle={describeDrinking(drinking)}
      open={openAdminSection === "drinking"}
      onToggle={() => setOpenAdminSection((k) => (k === "drinking" ? null : "drinking"))}
    >
      {!drinkingReady ? (
        <DrinkingSetupNotice />
      ) : (
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "minmax(0, 1fr)" }}>
          <div style={styles.helpText}>
            An optional game for the event. Drinks are logged on the Enter Scores screen with <b>+ Drink</b>. Gross
            scores are never changed, and with this off the app works exactly as before.
          </div>

          <SettingCheckbox
            setting={ENABLED}
            labelStyle={{ display: "flex", gap: 10, alignItems: "center", minHeight: 44, fontSize: 15 }}
            inputStyle={{ width: 22, height: 22 }}
            checked={enabled}
            onChange={(v) => {
              setEnabled(v);
              setMsg("");
            }}
          />

          {enabled && (
            <>
              <div style={{ display: "grid", gap: 8 }}>
                {listChoices("drinkingVariant").map((c) => choice(c.value, c.label, c.description))}
              </div>

              {variant === "min" ? (
                <SettingNumber
                  setting={MIN_DRINKS}
                  style={field}
                  value={minDrinks}
                  onChange={(v) => {
                    setMinDrinks(v);
                    setMsg("");
                  }}
                />
              ) : (
                <div style={{ display: "grid", gap: 10, gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" }}>
                  <SettingNumber
                    setting={CREDIT_PER_DRINK}
                    style={field}
                    value={creditPerDrink}
                    onChange={(v) => {
                      setCreditPerDrink(v);
                      setMsg("");
                    }}
                  />
                  <SettingNumber
                    setting={MAX_DRINKS}
                    style={field}
                    value={maxDrinks}
                    onChange={(v) => {
                      setMaxDrinks(v);
                      setMsg("");
                    }}
                  />
                </div>
              )}
            </>
          )}

          <button style={{ ...styles.bigBtn, minHeight: 48 }} onClick={save}>
            Save
          </button>
          {msg ? <div style={styles.helpText}>{msg}</div> : null}
        </div>
      )}
    </AdminSection>
  );
}
