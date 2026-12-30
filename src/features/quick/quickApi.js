// Quick Match's conversation with the database. Everything goes through four database functions (migration 0016) that
// each need the match's own id, so a match can only be reached by someone holding its link. Nothing here touches the
// tournament's tables.

import { supabase } from "../../lib/supabase";
import { isNotSetUp } from "../../lib/quickLinks";

function fail(error) {
  const e = new Error(isNotSetUp(error) ? "Quick Match needs a one-time database change." : error?.message || "Something went wrong.");
  e.notSetUp = isNotSetUp(error);
  throw e;
}

/** Starts a match and returns its id. players: [{ name, handicap, side: "a" | "b" }]. */
export async function createQuickMatch(config, players) {
  const { data, error } = await supabase.rpc("quick_match_create", { p_config: config, p_players: players });
  if (error) fail(error);
  return data;
}

/** The match { id, created_at, updated_at, config, players, scores }, or null when it doesn't exist (or has expired). */
export async function loadQuickMatch(id) {
  const { data, error } = await supabase.rpc("quick_match_get", { p_id: id });
  if (error) fail(error);
  return data || null;
}

/** Saves one hole. scores: { "0": 4, "1": 5, "2": null }: a number sets it, null clears it. Returns the match's scores. */
export async function saveQuickHole(id, hole, scores) {
  const { data, error } = await supabase.rpc("quick_match_save_hole", { p_id: id, p_hole: hole, p_scores: scores });
  if (error) fail(error);
  return data;
}

/** Adds a press (manual presses only; needs migration 0017). press: { id, of, from, by }. Returns the match's list of presses. */
export async function addQuickPress(id, press) {
  const { data, error } = await supabase.rpc("quick_match_add_press", { p_id: id, p_press: press });
  if (error) fail(error);
  return data;
}

/** Cancels a press, and any press made from it. Returns the match's list of presses. */
export async function removeQuickPress(id, pressId) {
  const { data, error } = await supabase.rpc("quick_match_remove_press", { p_id: id, p_press_id: pressId });
  if (error) fail(error);
  return data;
}

export async function deleteQuickMatch(id) {
  const { error } = await supabase.rpc("quick_match_delete", { p_id: id });
  if (error) fail(error);
}
