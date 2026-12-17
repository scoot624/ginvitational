// Admin controls drawn from one entry of the settings list (src/lib/settingsRegistry.js): the entry supplies the
// label and the allowed values. Each screen passes its own look (style props), so a control looks the same wherever it sits.

import { listChoices, numberDigits } from "../../lib/settingsRegistry";
import { THEME, styles } from "../../theme";

const MUTED_ROW = { display: "flex", gap: 10, alignItems: "center", fontSize: 13, color: THEME.textMuted };

/** A yes/no setting: a checkbox followed by the setting's label. */
export function SettingCheckbox({ setting, checked, onChange, labelStyle = MUTED_ROW, inputStyle }) {
  return (
    <label style={labelStyle}>
      <input type="checkbox" style={inputStyle} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {setting.label}
    </label>
  );
}

/** A list setting as radio buttons: "Label — description" for each choice. */
export function SettingRadios({ setting, value, onChange, name, rowStyle = MUTED_ROW }) {
  return listChoices(setting.key).map((c) => (
    <label key={c.value} style={rowStyle}>
      <input type="radio" name={name} checked={value === c.value} onChange={() => onChange(c.value)} />
      {c.description ? `${c.label} — ${c.description}` : c.label}
    </label>
  ));
}

/** A text setting: the input, with the default shown as the greyed-out example. */
export function SettingText({ setting, value, onChange, style }) {
  return <input style={style} value={value} onChange={(e) => onChange(e.target.value)} placeholder={setting.default} />;
}

/** A number setting: a labelled box that only takes digits (as many as the largest allowed value has). */
export function SettingNumber({ setting, value, onChange, style }) {
  return (
    <label style={styles.label}>
      {setting.label}
      <input
        style={style}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, numberDigits(setting.key)))}
      />
    </label>
  );
}
