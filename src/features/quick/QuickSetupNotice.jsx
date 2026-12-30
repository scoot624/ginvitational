// Shown on the Quick Match screens until the database has the Quick Match functions (migration 0016).
// The SQL is the migration file itself, so there is only one copy of it to keep right.

import { useState } from "react";
import quickMatchSql from "../../../supabase/migrations/0016_add_quick_match.sql?raw";
import { THEME, styles } from "../../theme";

export function QuickSetupNotice() {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ ...styles.card, border: `1px solid ${THEME.danger}` }}>
      <div style={styles.cardTitle}>One-time setup needed</div>
      <div style={styles.helpText}>
        Quick Match needs one new table and four small functions in the database. In Supabase, open <b>SQL Editor</b>,
        paste the text below and click <b>Run</b>, then come back here and reload this page. It doesn't change anything the
        tournament uses.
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
        {quickMatchSql}
      </pre>
      <button
        style={{ ...styles.smallBtn, marginTop: 8, minHeight: 44 }}
        onClick={() => {
          Promise.resolve(navigator.clipboard?.writeText(quickMatchSql)).then(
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
