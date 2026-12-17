// Saves a workbook plan (from lib/workbook planWorkbook) in a safe order: settings, rounds, then the tee sheet of each round.
// Every step is safe to repeat, so if one fails, fixing the problem and uploading the same file again finishes the job.

import { buildSettingsUpdate } from "../../lib/workbook";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { runTeeSheetImport } from "./runTeeSheetImport";

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * `app` = { appSettings, rounds, foursomes, initialLoad } as the app has them now.
 * Returns { ok, lines }: what was done (and, when not ok, the last line says what went wrong).
 */
export async function applyWorkbookPlan(plan, { appSettings, rounds, foursomes, initialLoad }) {
  const lines = [];
  const stop = (text) => ({ ok: false, lines: [...lines, `${text} Nothing after this step was done. Fix it and upload the same file again: the steps already done are skipped.`] });
  try {
    // 1. settings
    if (plan.settingChanges.length > 0) {
      const update = buildSettingsUpdate(plan.settingChanges, appSettings);
      const { error } = await supabase.from("app_settings").update({ ...update, updated_at: new Date().toISOString() }).eq("id", 1);
      if (error) return stop(`Couldn't save the settings: ${errToText(error)}.`);
      lines.push(`Settings changed: ${plan.settingChanges.length}`);
    }

    // 2. rounds
    if (plan.roundsToAdd.length > 0) {
      const rows = plan.roundsToAdd.map((label, i) => ({ label, sort_order: (rounds || []).length + i, is_active: false }));
      const { error } = await supabase.from("rounds").insert(rows);
      if (error) return stop(`Couldn't add the rounds: ${errToText(error)}.`);
      lines.push(`Rounds added: ${plan.roundsToAdd.length}`);
    }
    const fresh = await supabase.from("rounds").select("id,label,is_active");
    if (fresh.error) return stop(`Couldn't read the rounds: ${errToText(fresh.error)}.`);
    const roundByLabel = new Map((fresh.data || []).map((r) => [norm(r.label), r]));
    if (plan.activeRoundLabel) {
      const target = roundByLabel.get(norm(plan.activeRoundLabel));
      if (!target) return stop(`Couldn't find the round "${plan.activeRoundLabel}" to make it active.`);
      const clear = await supabase.from("rounds").update({ is_active: false }).eq("is_active", true);
      if (clear.error) return stop(`Couldn't change the active round: ${errToText(clear.error)}.`);
      const set = await supabase.from("rounds").update({ is_active: true }).eq("id", target.id);
      if (set.error) return stop(`Couldn't change the active round: ${errToText(set.error)}.`);
      lines.push(`Active round: ${target.label}`);
    }

    // 3. tee sheets, one round at a time
    for (const t of plan.tee) {
      const round = roundByLabel.get(norm(t.roundLabel));
      if (!round) return stop(`Couldn't find the round "${t.roundLabel}".`);
      let last = "";
      const ok = await runTeeSheetImport({ foursomes, initialLoad }, t.rows, {
        replace: false,
        moveExisting: true,
        targetRoundId: round.id,
        say: (m) => {
          last = m;
        },
      });
      if (!ok) return stop(`${t.roundLabel}: ${last || "the tee sheet import failed."}`);
      lines.push(`${plan.multiRound ? `${t.roundLabel}: ` : ""}${last.replace(/^Import complete ✅ /, "")}`);
    }

    await initialLoad();
    return { ok: true, lines };
  } catch (e) {
    console.error(e);
    return stop(`Something went wrong: ${errToText(e)}.`);
  }
}
