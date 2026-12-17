// Admin → More settings: any setting in the list that has no Admin screen of its own shows up here automatically,
// so adding a setting to src/lib/settingsRegistry.js is all it takes. Hidden while there is nothing to show.

import { useState } from "react";
import { AdminSection } from "../../components/AdminSection";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { SETTINGS, listChoices, numberLimits, readBrowserSetting, writeBrowserSetting } from "../../lib/settingsRegistry";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { THEME, styles } from "../../theme";
import { SettingCheckbox } from "./SettingControl";

const extras = SETTINGS.filter((s) => !s.adminSection);

function MoreSettingRow({ s, adminOn, appSettings, loadAppSettings }) {
  const { storage } = s;
  // the saved value
  const saved = (() => {
    if (storage.kind === "browser") return readBrowserSetting(s.key);
    const col = appSettings[storage.column];
    const v = storage.kind === "json" ? col && col[storage.field] : col;
    return v === undefined || v === null ? s.default : v;
  })();
  const [draft, setDraft] = useState(saved);
  const [msg, setMsg] = useState("");
  const columnMissing = storage.kind !== "browser" && !(storage.column in appSettings);

  async function save(next) {
    if (!adminOn) return alert("Admin only.");
    if (s.type === "number") {
      const { min, max } = numberLimits(s.key);
      const n = Number(next);
      if (!Number.isFinite(n) || n < min || n > max) return setMsg(`Use a whole number from ${min} to ${max}.`);
      next = n;
    }
    if (s.type === "list" && !listChoices(s.key).some((c) => c.value === next)) return setMsg("Pick one of the choices.");
    if (storage.kind === "browser") {
      writeBrowserSetting(s.key, next);
      setDraft(next);
      return setMsg("Saved ✅");
    }
    if (columnMissing) return setMsg("This one needs a one-time database change before it can be saved.");
    const value = storage.kind === "json" ? { ...(appSettings[storage.column] || {}), [storage.field]: next } : next;
    setMsg("Saving…");
    const { error } = await supabase.from("app_settings").update({ [storage.column]: value, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) {
      console.error(error);
      return setMsg(`Error saving: ${errToText(error)}`);
    }
    await loadAppSettings();
    setMsg("Saved ✅");
  }

  const field = { ...styles.input, fontSize: 16, minHeight: 46, boxSizing: "border-box", width: "100%" };
  let control;
  if (s.type === "yesno") {
    control = <SettingCheckbox setting={s} checked={!!draft} onChange={(v) => { setDraft(v); save(v); }} />;
  } else if (s.type === "list") {
    control = (
      <label style={styles.label}>
        {s.label}
        <select style={field} value={draft} onChange={(e) => { setDraft(e.target.value); save(e.target.value); }}>
          {listChoices(s.key).map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
    );
  } else {
    control = (
      <div style={{ display: "grid", gap: 8 }}>
        <label style={styles.label}>
          {s.label}
          <input
            style={field}
            type={s.type === "date" ? "date" : "text"}
            inputMode={s.type === "number" ? "numeric" : undefined}
            value={draft ?? ""}
            placeholder={s.default == null ? "" : String(s.default)}
            onChange={(e) => { setDraft(e.target.value); setMsg(""); }}
          />
        </label>
        <button style={{ ...styles.smallBtn, minHeight: 44, justifySelf: "start" }} onClick={() => save(draft)}>
          Save
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 6 }}>
      {control}
      <div style={styles.helpText}>{s.note}</div>
      {columnMissing ? <div style={{ fontSize: 12, color: THEME.danger }}>Saved with the event, but the database doesn't have this column yet.</div> : null}
      {msg ? <div style={styles.helpText}>{msg}</div> : null}
    </div>
  );
}

export function MoreSettingsSection({ adminOn, openAdminSection, setOpenAdminSection }) {
  const { appSettings, loadAppSettings } = useEventDataContext();
  if (extras.length === 0) return null;

  const sections = [...new Set(extras.map((s) => s.section))];
  return (
    <AdminSection
      title="More settings"
      subtitle={`${extras.length} setting${extras.length === 1 ? "" : "s"}`}
      open={openAdminSection === "moreSettings"}
      onToggle={() => setOpenAdminSection((k) => (k === "moreSettings" ? null : "moreSettings"))}
    >
      <div style={{ display: "grid", gap: 16 }}>
        {sections.map((section) => (
          <div key={section} style={{ display: "grid", gap: 12 }}>
            <div style={styles.sectionLabel}>{section}</div>
            {extras
              .filter((s) => s.section === section)
              .map((s) => (
                <MoreSettingRow key={s.key} s={s} adminOn={adminOn} appSettings={appSettings} loadAppSettings={loadAppSettings} />
              ))}
          </div>
        ))}
      </div>
    </AdminSection>
  );
}
