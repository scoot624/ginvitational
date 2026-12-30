// Saves a workbook plan (from lib/workbook planWorkbook) in a safe order: rounds, then the players and foursomes of each round, then the settings.
// Every step is safe to repeat, so if one fails, fixing the problem and uploading the same file again finishes the job.

import { settingFor, writeBrowserSetting } from "../../lib/settingsRegistry";
import { buildSettingsUpdate } from "../../lib/workbook";
import { supabase } from "../../lib/supabase";
import { errToText } from "../../lib/util";
import { applyGamePlans } from "./applyGames";
import { runTeeSheetImport } from "./runTeeSheetImport";

/** Fired on the window after an import changes a setting kept on this device, so screens showing it can re-read it. */
export const DEVICE_SETTINGS_EVENT = "ginv:device-settings";

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * `app` = { appSettings, rounds, foursomes, initialLoad } as the app has them now.
 * Returns { ok, lines }: what was done (and, when not ok, the last line says what went wrong).
 */
export async function applyWorkbookPlan(plan, { appSettings, rounds, foursomes, initialLoad }) {
  const lines = [];
  const stop = (text) => ({ ok: false, lines: [...lines, `${text} Nothing after this step was done. Fix it and upload the same file again: the steps already done are skipped.`] });
  try {
    // 1. rounds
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

    // 2. players and foursomes, one round at a time
    for (const t of plan.tee) {
      const round = roundByLabel.get(norm(t.roundLabel));
      if (!round) return stop(`Couldn't find the round "${t.roundLabel}".`);
      let last = "";
      const ok = await runTeeSheetImport({ foursomes, initialLoad }, t.rows, {
        replace: !!plan.replace, // the Replace checkbox: clear this round's foursomes first
        moveExisting: true,
        targetRoundId: round.id,
        say: (m) => {
          last = m;
        },
      });
      if (!ok) return stop(`${t.roundLabel}: ${last || "the tee sheet import failed."}`);
      lines.push(`${plan.multiRound ? `${t.roundLabel}: ` : ""}${last.replace(/^Import complete ✅ /, "")}`);
    }

    // 3. games (their teams are made from the foursomes just saved, a Ryder Cup's sides from the Side column)
    if ((plan.games || []).some((g) => g.action === "create")) {
      const made = await applyGamePlans(plan.games);
      lines.push(...made.lines);
      if (!made.ok) return stop("The games couldn't all be made.");
    }

    // 4. settings, the same way Admin saves them: with the event, or (a per-device choice like the QR code) on this device
    if (plan.settingChanges.length > 0) {
      const update = buildSettingsUpdate(plan.settingChanges, appSettings);
      if (Object.keys(update).length > 0) {
        const { error } = await supabase.from("app_settings").update({ ...update, updated_at: new Date().toISOString() }).eq("id", 1);
        if (error) return stop(`The players and foursomes were saved, but the settings couldn't be: ${errToText(error)}.`);
      }
      let device = false;
      for (const ch of plan.settingChanges) {
        if (settingFor(ch.key).storage.kind !== "browser") continue;
        writeBrowserSetting(ch.key, ch.to);
        device = true;
      }
      // tell the open screens that a per-device setting (like the QR code) just changed
      if (device && typeof window !== "undefined") window.dispatchEvent(new Event(DEVICE_SETTINGS_EVENT));
      lines.push(`Settings changed: ${plan.settingChanges.length}`);
    }

    await initialLoad();
    return { ok: true, lines };
  } catch (e) {
    console.error(e);
    return stop(`Something went wrong: ${errToText(e)}.`);
  }
}
