// Shown on the Quick Match screens until the database has the Quick Match functions (migration 0016).
// The SQL is the migration file itself, so there is only one copy of it to keep right.

import { useState } from "react";
import quickMatchSql from "../../../supabase/migrations/0016_add_quick_match.sql?raw";
import pressesSql from "../../../supabase/migrations/0017_add_quick_match_presses.sql?raw";
import autoPressSql from "../../../supabase/migrations/0019_quick_match_press_on_auto.sql?raw";
import { THEME, styles } from "../../theme";

/** which: "match" (the first Quick Match setup, 0016), "presses" (0017, to press by hand) or "autoPress" (0019, to press by hand in Auto). */
export function QuickSetupNotice({ which = "match" }) {
  const [copied, setCopied] = useState(false);
  const sql = which === "autoPress" ? autoPressSql : which === "presses" ? pressesSql : quickMatchSql;
  return (
    <div style={{ ...styles.card, border: `1px solid ${THEME.danger}` }}>
      <div style={styles.cardTitle}>One-time setup needed</div>
      <div style={styles.helpText}>
        {which !== "match"
          ? "Pressing by hand needs one small addition to the database. "
          : "Quick Match needs one new table and four small functions in the database. "}
        In Supabase, open <b>SQL Editor</b>, paste the text below and click <b>Run</b>, then come back here and reload this page. It
        doesn't change anything the tournament uses.
      </div>
      <pre
        style={{
          whiteSpace: "pre-wrap",
          marginTop: 8,
          padding: 10,
          borderRadius: 12,
          border: `1px solid ${THEME.border}`,
          background: "rgba(22,35,29,0.05)",
          fontSize: 12,
          color: THEME.text,
          maxHeight: 220,
          overflowY: "auto",
        }}
      >
        {sql}
      </pre>
      <button
        style={{ ...styles.smallBtn, marginTop: 8, minHeight: 44 }}
        onClick={() => {
          Promise.resolve(navigator.clipboard?.writeText(sql)).then(
            () => setCopied(true),
            () => setCopied(false)
          );
        }}
      >
        {copied ? "Copied ✅" : "Copy SQL"}
      </button>
    </div>
  );
}
