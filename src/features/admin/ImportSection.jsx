import { useMemo, useState } from "react";
import { AdminSection } from "../../components/AdminSection";
import { useEventDataContext } from "../../hooks/eventDataContext";
import { excelTimeToDbTime, formatTeeTime } from "../../lib/teeSheet";
import { parseWorkbook, planWorkbook } from "../../lib/workbook";
import { THEME, styles } from "../../theme";
import { applyWorkbookPlan } from "../import/applyWorkbook";
import { readWorkbookFile } from "../import/readWorkbook";
import { downloadWorkbookTemplate } from "../import/workbookTemplate";

// Admin → Import Players & Settings: upload the Excel workbook, check the preview (errors block it, warnings don't), then Import.
// The Players sheet gives the players and foursomes; the optional Settings sheet gives the event's options. An old one-sheet
// tee sheet file works too.

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function Block({ title, color, children }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ ...styles.sectionLabel, color: color || undefined }}>{title}</div>
      {children}
    </div>
  );
}

export function ImportSection({ adminOn, openAdminSection, setOpenAdminSection }) {
  const { players, appSettings, rounds, foursomes, foursomePlayers, games, matchReady, initialLoad, activeRound } = useEventDataContext();

  const [parsed, setParsed] = useState(null);
  const [fileName, setFileName] = useState("");
  const [fileKey, setFileKey] = useState(0); // changes to clear the file box
  const [replace, setReplace] = useState(true); // clear the round's existing foursomes first (the old checkbox, on by default)
  const [importRoundId, setImportRoundId] = useState(null);
  const [msg, setMsg] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const multiRound = !!appSettings.multi_round_enabled;
  const defaultRoundLabel = multiRound ? rounds.find((r) => r.id === (importRoundId || activeRound?.id))?.label : undefined;

  // always worked out against the event as it is right now, so the preview can't go stale
  const plan = useMemo(
    () => (parsed ? planWorkbook(parsed, { appSettings, rounds, foursomes, players, foursomePlayers, games, matchReady, replace, defaultRoundLabel }) : null),
    [parsed, appSettings, rounds, foursomes, players, foursomePlayers, games, matchReady, replace, defaultRoundLabel]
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

  function cancel() {
    setParsed(null);
    setFileName("");
    setResult(null);
    setMsg("");
    setFileKey((k) => k + 1);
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

  async function runImport() {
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

  // "Row 14: ..." for the players sheet, "Settings, row 9: ..." for another sheet
  const where = (p) => (p.row ? (p.sheet && p.sheet !== "Players" && p.sheet !== parsed?.playersSheet ? `${p.sheet}, row ${p.row}: ` : `Row ${p.row}: `) : "");
  const c = plan ? plan.counts : null;
  const summary = (() => {
    if (!plan) return "";
    if (plan.nothingToDo) return "Everything in this file is already set up. Nothing to import.";
    const bits = [];
    if (c.newPlayers > 0) bits.push(`create ${plural(c.newPlayers, "new player")}`);
    if (c.updatedPlayers > 0) bits.push(`update ${plural(c.updatedPlayers, "existing player")}`);
    if (c.newGroups > 0) bits.push(`create ${plural(c.newGroups, "foursome")}`);
    if (c.roundsAdded > 0) bits.push(`add ${plural(c.roundsAdded, "round")}`);
    if (c.newGames > 0) bits.push(`create ${plural(c.newGames, "game")}`);
    if (c.settings > 0) bits.push(`change ${plural(c.settings, "setting")}`);
    if (bits.length === 0) return "This will update the existing foursomes.";
    return `This will ${bits.length > 1 ? `${bits.slice(0, -1).join(", ")}, and ${bits[bits.length - 1]}` : bits[0]}.`;
  })();

  return (
    <AdminSection
      title="Import Players & Settings"
      subtitle={players.length > 0 ? `${players.length} players imported` : "No import yet"}
      open={openAdminSection === "import"}
      onToggle={() => setOpenAdminSection((k) => (k === "import" ? null : "import"))}
    >
      {/* gridTemplateColumns: minmax(0,1fr) instead of the implicit default column — a grid track otherwise sizes to the widest
          child's min-content (e.g. the preview below), which stretches every other field in this grid along with it. */}
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "minmax(0, 1fr)" }}>
        {multiRound && (
          <label style={styles.label}>
            Round
            <select style={styles.input} value={importRoundId || activeRound?.id || ""} onChange={(e) => setImportRoundId(e.target.value)}>
              {rounds.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                  {r.is_active ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        <div style={{ display: "grid", gap: 6 }}>
          <button style={{ ...styles.smallBtn, minHeight: 44, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center" }} onClick={download}>
            ⬇ Download Excel template
          </button>
          <div style={styles.helpText}>
            Fill in the Players sheet (one row per player) and, if you like, the Settings, Rounds and Games sheets, then choose the file below. You'll see a preview first, and nothing is saved until you press Import. The last sheet explains each column.
          </div>
        </div>

        <input key={fileKey} type="file" accept=".xlsx,.xls" onChange={(e) => onFile(e.target.files?.[0] || null)} />

        <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: THEME.textMuted }}>
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          Replace existing foursomes + assignments first (recommended)
        </label>

        {msg ? <div style={styles.helpText}>{msg}</div> : null}

        {plan ? (
          <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
            <div style={{ fontWeight: 800, overflowWrap: "anywhere" }}>Preview of {fileName}</div>
            <div style={{ fontSize: 14 }}>{summary}</div>

            {plan.errors.length > 0 ? (
              <Block title={`Errors (${plan.errors.length}): fix these to import`} color={THEME.danger}>
                {plan.errors.map((p, i) => (
                  <div key={i} style={{ fontSize: 13, color: THEME.danger, fontWeight: 700 }}>
                    ✖ {where(p)}
                    {p.text}
                  </div>
                ))}
              </Block>
            ) : null}

            {plan.warnings.length > 0 ? (
              <Block title={`Warnings (${plan.warnings.length}): these won't stop the import`}>
                {plan.warnings.map((p, i) => (
                  <div key={i} style={{ fontSize: 13, color: THEME.textMuted }}>
                    • {where(p)}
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
                    {s.device ? <span style={{ color: THEME.textMuted }}> (this device only)</span> : null}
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

            {plan.games.length > 0 ? (
              <Block title={`Games (${c.newGames} to create${c.existingGames > 0 ? `, ${c.existingGames} already in the event` : ""})`}>
                {plan.games.map((g) => (
                  <div key={g.name} style={{ ...styles.foursomeCard, display: "grid", gap: 4, opacity: g.action === "exists" ? 0.65 : 1 }}>
                    <div style={{ fontWeight: 900, overflowWrap: "anywhere" }}>
                      {g.name} <span style={{ fontWeight: 600, color: THEME.textMuted }}>{g.formatLabel} • {g.action === "exists" ? "(already there, left as it is)" : "(new)"}</span>
                    </div>
                    {g.lines.map((l, i) => (
                      <div key={i} style={{ fontSize: 12, color: THEME.textMuted }}>
                        {l}
                      </div>
                    ))}
                    {g.sideA && g.sideB ? (
                      <div style={{ fontSize: 13, overflowWrap: "anywhere" }}>
                        <b>{g.spec.sideA}</b>: {g.sideA.join(", ") || "nobody"}
                        <br />
                        <b>{g.spec.sideB}</b>: {g.sideB.join(", ") || "nobody"}
                      </div>
                    ) : null}
                  </div>
                ))}
              </Block>
            ) : null}

            {plan.tee.map((t) => (
              <Block key={t.roundLabel} title={`${plan.multiRound ? `${t.roundLabel}: ` : "Foursomes: "}${plural(t.groups.length, "foursome")}, ${plural(t.rows.length, "player row")}`}>
                {plan.replace && t.clearing > 0 ? (
                  <div style={{ fontSize: 13, color: THEME.danger, fontWeight: 700 }}>
                    Replace is on: the {plural(t.clearing, "existing foursome")} will be removed and rebuilt from this file. Their codes change unless you type codes in the Code column. Scores aren't touched.
                  </div>
                ) : null}
                {t.groups.map((g) => (
                  <div key={g.name} style={{ ...styles.foursomeCard, display: "grid", gap: 4 }}>
                    <div style={{ fontWeight: 900, overflowWrap: "anywhere" }}>
                      {g.name} <span style={{ fontWeight: 600, color: THEME.textMuted }}>{g.newGroup ? "(new)" : "(existing)"}</span>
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

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                style={{ ...styles.bigBtn, flex: 1, minHeight: 48, opacity: busy || !plan.ok || plan.nothingToDo ? 0.55 : 1 }}
                disabled={busy || !plan.ok || plan.nothingToDo}
                onClick={runImport}
              >
                {busy ? "Importing…" : "Import"}
              </button>
              <button style={{ ...styles.smallBtn, minHeight: 48 }} disabled={busy} onClick={cancel}>
                Cancel
              </button>
            </div>
            {!plan.ok ? <div style={{ fontSize: 12, color: THEME.danger }}>Fix the errors above in the file and choose it again. Nothing has been saved.</div> : null}
          </div>
        ) : null}

        {result ? (
          <div style={{ display: "grid", gap: 4 }}>
            <div style={{ fontWeight: 800, color: result.ok ? THEME.text : THEME.danger }}>{result.ok ? "Import complete ✅" : "Stopped"}</div>
            {result.lines.map((l, i) => (
              <div key={i} style={{ fontSize: 13, overflowWrap: "anywhere" }}>
                {l}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </AdminSection>
  );
}
