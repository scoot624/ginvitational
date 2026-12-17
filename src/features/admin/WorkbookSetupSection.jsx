import { useMemo, useState } from "react";
import { AdminSection } from "../../components/AdminSection";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { excelTimeToDbTime, formatTeeTime } from "../../lib/teeSheet";
import { SHEET, parseWorkbook, planWorkbook } from "../../lib/workbook";
import { THEME, styles } from "../../theme";
import { applyWorkbookPlan } from "../import/applyWorkbook";
import { readWorkbookFile } from "../import/readWorkbook";
import { downloadWorkbookTemplate } from "../import/workbookTemplate";

// Admin → Set up from workbook: download the template, fill it in, upload it, check the preview, press Apply.

function Block({ title, children }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={styles.sectionLabel}>{title}</div>
      {children}
    </div>
  );
}

export function WorkbookSetupSection({ adminOn, openAdminSection, setOpenAdminSection }) {
  const { appSettings, rounds, foursomes, players, foursomePlayers, initialLoad } = useEventDataContext();
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState(null);
  const [fileKey, setFileKey] = useState(0); // changes to clear the file box
  const [msg, setMsg] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  // always worked out against the event as it is right now, so the preview can't go stale
  const plan = useMemo(
    () => (parsed ? planWorkbook(parsed, { appSettings, rounds, foursomes, players, foursomePlayers }) : null),
    [parsed, appSettings, rounds, foursomes, players, foursomePlayers]
  );

  async function onFile(file) {
    setResult(null);
    setMsg("");
    setParsed(null);
    setFileName(file ? file.name : "");
    if (!file) return;
    try {
      setParsed(parseWorkbook(await readWorkbookFile(file)));
    } catch (e) {
      console.error(e);
      setMsg("Could not read that Excel file.");
    }
  }

  async function download() {
    try {
      setMsg("Making the template…");
      await downloadWorkbookTemplate();
      setMsg("");
    } catch (e) {
      console.error(e);
      setMsg("Could not make the template.");
    }
  }

  async function apply() {
    if (!adminOn) return alert("Admin only.");
    if (!plan || !plan.ok || plan.nothingToDo) return;
    setBusy(true);
    setResult(null);
    const r = await applyWorkbookPlan(plan, { appSettings, rounds, foursomes, initialLoad });
    setResult(r);
    setBusy(false);
    if (r.ok) {
      setParsed(null);
      setFileName("");
      setFileKey((k) => k + 1);
    }
  }

  const c = plan ? plan.counts : null;
  return (
    <AdminSection
      title="Set up from workbook"
      subtitle="Settings, rounds and the tee sheet from one Excel file"
      open={openAdminSection === "workbook"}
      onToggle={() => setOpenAdminSection((k) => (k === "workbook" ? null : "workbook"))}
    >
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "minmax(0, 1fr)" }}>
        <div style={styles.helpText}>
          Download the workbook, fill in the sheets you need, then upload it. You'll see a preview of every change first, and nothing is saved until you press Apply. Nothing is ever deleted.
        </div>
        <button style={{ ...styles.smallBtn, minHeight: 44 }} onClick={download}>
          ⬇ Download workbook template
        </button>
        <input key={fileKey} type="file" accept=".xlsx,.xls" onChange={(e) => onFile(e.target.files?.[0] || null)} />
        {msg ? <div style={styles.helpText}>{msg}</div> : null}

        {plan ? (
          <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
            <div style={{ fontWeight: 800 }}>
              Preview of <span style={{ overflowWrap: "anywhere" }}>{fileName}</span>
            </div>

            {plan.problems.length > 0 ? (
              <Block title={plan.errors.length > 0 ? "Fix these first" : "Heads up"}>
                {plan.problems.map((p, i) => (
                  <div key={i} style={{ fontSize: 13, color: p.level === "error" ? THEME.danger : THEME.textMuted, fontWeight: p.level === "error" ? 700 : 400 }}>
                    {p.level === "error" ? "✖ " : "• "}
                    {p.sheet ? `${p.sheet}${p.row ? `, row ${p.row}` : ""}: ` : ""}
                    {p.text}
                  </div>
                ))}
              </Block>
            ) : null}

            {plan.settingChanges.length > 0 ? (
              <Block title={`Settings (${plan.settingChanges.length} to change)`}>
                {plan.settingChanges.map((s) => (
                  <div key={s.key} style={{ fontSize: 13, overflowWrap: "anywhere" }}>
                    <b>{s.label}</b>: {s.fromText} → <b>{s.toText}</b>
                  </div>
                ))}
              </Block>
            ) : null}

            {plan.roundsToAdd.length > 0 || plan.activeRoundLabel ? (
              <Block title="Rounds">
                {plan.roundsToAdd.map((l) => (
                  <div key={l} style={{ fontSize: 13 }}>
                    Add round <b>{l}</b>
                  </div>
                ))}
                {plan.activeRoundLabel ? <div style={{ fontSize: 13 }}>Make <b>{plan.activeRoundLabel}</b> the active round</div> : null}
              </Block>
            ) : null}

            {plan.tee.map((t) => (
              <Block key={t.roundLabel} title={`${plan.multiRound ? `${t.roundLabel}: ` : "Groups: "}${t.groups.length} group${t.groups.length === 1 ? "" : "s"}, ${t.rows.length} player row${t.rows.length === 1 ? "" : "s"}`}>
                {t.groups.map((g) => (
                  <div key={g.name} style={{ ...styles.foursomeCard, display: "grid", gap: 4 }}>
                    <div style={{ fontWeight: 900, overflowWrap: "anywhere" }}>
                      {g.name} <span style={{ fontWeight: 600, color: THEME.textMuted }}>{g.newGroup ? "(new group)" : "(existing group)"}</span>
                    </div>
                    <div style={{ fontSize: 12, color: THEME.textMuted }}>
                      {g.newGroup ? `Tee ${formatTeeTime(excelTimeToDbTime(g.teeTime)) || "—"} • Hole ${g.startingHole}` : "Tee time and hole stay as they are"}
                      {g.code ? (
                        <>
                          {" • "}Code <b style={{ fontFamily: "ui-monospace, Menlo, Consolas, monospace" }}>{g.code}</b>
                          {g.codeChange ? ` (was ${g.codeChange.from})` : g.newGroup ? "" : " (unchanged)"}
                        </>
                      ) : g.newGroup ? (
                        " • Random code"
                      ) : null}
                    </div>
                    <div style={{ fontSize: 13, overflowWrap: "anywhere" }}>
                      {g.players.map((p, i) => (
                        <span key={i}>
                          {i > 0 ? ", " : ""}
                          {p.name} ({p.handicap}){p.isNew ? " ✚" : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                {t.moves.map((m, i) => (
                  <div key={i} style={{ fontSize: 13 }}>
                    ↪ <b>{m.player}</b> moves from {m.from} to {m.to}
                  </div>
                ))}
              </Block>
            ))}

            <div style={{ fontSize: 13, color: THEME.textMuted }}>
              {plan.nothingToDo
                ? "Everything in this workbook is already set up. Nothing to change."
                : `${c.settings} setting${c.settings === 1 ? "" : "s"} • ${c.roundsAdded} new round${c.roundsAdded === 1 ? "" : "s"} • ${c.newGroups} new group${c.newGroups === 1 ? "" : "s"} • ${c.newPlayers} new player${c.newPlayers === 1 ? "" : "s"} (✚) • ${c.updatedPlayers} updated${c.moves ? ` • ${c.moves} moved` : ""}${c.codeChanges ? ` • ${c.codeChanges} code change${c.codeChanges === 1 ? "" : "s"}` : ""}`}
            </div>

            <button
              style={{ ...styles.bigBtn, minHeight: 48, opacity: busy || !plan.ok || plan.nothingToDo ? 0.55 : 1 }}
              disabled={busy || !plan.ok || plan.nothingToDo}
              onClick={apply}
            >
              {busy ? "Applying…" : "Apply this workbook"}
            </button>
            {!plan.ok ? <div style={{ fontSize: 12, color: THEME.danger }}>Fix the problems above in the workbook and upload it again.</div> : null}
          </div>
        ) : null}

        {result ? (
          <div style={{ display: "grid", gap: 4 }}>
            <div style={{ fontWeight: 800, color: result.ok ? THEME.text : THEME.danger }}>{result.ok ? "Done ✅" : "Stopped"}</div>
            {result.lines.map((l, i) => (
              <div key={i} style={{ fontSize: 13, overflowWrap: "anywhere" }}>
                {l}
              </div>
            ))}
          </div>
        ) : null}
        <div style={{ fontSize: 11, color: THEME.textMuted }}>
          Sheets read: {SHEET.settings}, {SHEET.rounds}, {SHEET.teeSheet}. The old one-sheet tee sheet file also works here.
        </div>
      </div>
    </AdminSection>
  );
}
