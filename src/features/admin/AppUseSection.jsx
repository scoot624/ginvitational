import { useCallback, useEffect, useState } from "react";
import usageSql from "../../../supabase/migrations/0020_add_app_usage.sql?raw";
import { AdminSection } from "../../components/AdminSection";
import { isNotSetUp } from "../../lib/quickLinks";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { THEME, styles } from "../../theme";

// Admin > App Use: how many different phones have opened the app. Totals only.

const SPANS = [["today", "Today"], ["week", "Last 7 days"], ["month", "Last 30 days"]];

export function AppUseSection({ openAdminSection, setOpenAdminSection }) {
  const open = openAdminSection === "appUse";
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState(""); // "" | "setup" | an error message
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const { data: totals, error } = await supabase.rpc("app_usage_summary");
    if (error) setProblem(isNotSetUp(error) ? "setup" : errToText(error));
    else {
      setProblem("");
      setData(totals);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set once the database answers
    if (open) load();
  }, [open, load]);

  const cell = { padding: "8px 4px", textAlign: "right", borderBottom: `1px solid ${THEME.border}` };
  return (
    <AdminSection title="App Use" subtitle="How many people are using the app" open={open} onToggle={() => setOpenAdminSection(open ? null : "appUse")}>
      {problem === "setup" ? (
        <>
          <div style={styles.helpText}>
            Counting needs one small addition to the database. In Supabase, open <b>SQL Editor</b>, paste the text below and click <b>Run</b>. Counting starts from then.
          </div>
          <pre style={{ whiteSpace: "pre-wrap", marginTop: 8, padding: 10, borderRadius: 12, border: `1px solid ${THEME.border}`, background: "rgba(22,35,29,0.05)", fontSize: 12, maxHeight: 220, overflowY: "auto" }}>{usageSql}</pre>
          <button
            style={{ ...styles.smallBtn, marginTop: 8, minHeight: 44 }}
            onClick={() => Promise.resolve(navigator.clipboard?.writeText(usageSql)).then(() => setCopied(true), () => setCopied(false))}
          >
            {copied ? "Copied ✅" : "Copy SQL"}
          </button>
        </>
      ) : problem ? (
        <div style={styles.helpText}>Couldn't load the numbers: {problem}</div>
      ) : !data ? (
        <div style={styles.helpText}>Loading…</div>
      ) : (
        <>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ fontSize: 12, color: THEME.textMuted }}>
                <th scope="col" style={{ ...cell, textAlign: "left" }}>Phones</th>
                <th scope="col" style={cell}>All</th>
                <th scope="col" style={cell}>Quick Match</th>
                <th scope="col" style={cell}>Tournament</th>
              </tr>
            </thead>
            <tbody>
              {SPANS.map(([key, label]) => (
                <tr key={key}>
                  <th scope="row" style={{ ...cell, textAlign: "left" }}>{label}</th>
                  <td style={{ ...cell, fontWeight: 900 }}>{data[key]?.phones ?? 0}</td>
                  <td style={cell}>{data[key]?.quick ?? 0}</td>
                  <td style={cell}>{data[key]?.tournament ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={styles.helpText}>
            Each phone counts once, however often it opens the app. Someone with two devices counts twice. Tournament includes the homepage. No names are recorded.
          </div>
        </>
      )}
      {problem !== "setup" && (
        <button style={{ ...styles.smallBtn, marginTop: 10, minHeight: 44 }} onClick={load}>Refresh</button>
      )}
    </AdminSection>
  );
}
