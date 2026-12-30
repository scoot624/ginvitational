// Saves the games a workbook plan creates (the same rows Admin → Add Game saves), after the players and foursomes are in,
// because a team game's teams are made from the foursomes and a Ryder Cup's sides from the Side column.
// A game that can't be finished is removed again (its teams go with it), so uploading the same file again starts it afresh
// instead of finding half a game and skipping it.

import { gameInsertFromSpec } from "../../lib/gameBuilder";
import { supabase } from "../../lib/supabase";
import { teamGroupsForSize, teamPool } from "../../lib/teamBuilder";
import { errToText } from "../../lib/util";

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

async function makeTeam(gameId, name, playerIds) {
  const t = await supabase.from("game_teams").insert({ game_id: gameId, name }).select("id").single();
  if (t.error) return { error: `couldn't make the team "${name}": ${errToText(t.error)}` };
  if (playerIds.length > 0) {
    const m = await supabase.from("game_team_members").insert(playerIds.map((player_id) => ({ game_id: gameId, team_id: t.data.id, player_id })));
    if (m.error) return { error: `couldn't put players on "${name}": ${errToText(m.error)}` };
  }
  return { id: t.data.id };
}

/** `entries` = plan.games. Returns { ok, lines } (when not ok, the last line says what went wrong). */
export async function applyGamePlans(entries) {
  const creates = (entries || []).filter((e) => e.action === "create");
  const lines = [];
  if (creates.length === 0) return { ok: true, lines };

  const [pl, fo, fp, rd] = await Promise.all([
    supabase.from("players").select("id,name,handicap,team_label"),
    supabase.from("foursomes").select("id,group_name,round_id"),
    supabase.from("foursome_players").select("foursome_id,player_id"),
    supabase.from("rounds").select("id,is_active"),
  ]);
  const bad = [pl, fo, fp, rd].find((r) => r.error);
  if (bad) return { ok: false, lines: [`Couldn't read the players to build the games: ${errToText(bad.error)}.`] };
  const players = pl.data || [];
  const idByName = new Map(players.map((p) => [norm(p.name), p.id]));
  const activeRound = (rd.data || []).find((r) => r.is_active) || (rd.data || [])[0];

  for (const e of creates) {
    const spec = e.spec;
    const made = await supabase.from("games").insert(gameInsertFromSpec(spec)).select("id").single();
    if (made.error) return { ok: false, lines: [...lines, `Couldn't create "${spec.name}": ${errToText(made.error)}.`] };
    const gameId = made.data.id;
    const undo = async (text) => {
      await supabase.from("games").delete().eq("id", gameId);
      return { ok: false, lines: [...lines, `"${spec.name}": ${text}. It was removed again, so uploading the same file once more starts it afresh.`] };
    };

    if (spec.isTeam) {
      const teams = teamGroupsForSize(teamPool(players, fo.data || [], fp.data || [], activeRound?.id).teams, spec.teamSize, "balanced").filter((g) => g.members.length > 0);
      if (teams.length === 0) return undo("there were no teams to build from");
      for (const t of teams) {
        const r = await makeTeam(gameId, t.label, t.members.map((m) => m.id));
        if (r.error) return undo(r.error);
      }
      lines.push(`Game created: ${spec.name} (${teams.length} team${teams.length === 1 ? "" : "s"})`);
      continue;
    }

    if (spec.format === "ryder_cup") {
      const sides = [];
      for (const [sideName, names] of [[spec.sideA, e.sideA], [spec.sideB, e.sideB]]) {
        const ids = names.map((n) => idByName.get(norm(n))).filter(Boolean);
        if (ids.length !== names.length) return undo(`some players on ${sideName} weren't found after the import`);
        const r = await makeTeam(gameId, sideName, ids);
        if (r.error) return undo(r.error);
        sides.push(r.id);
      }
      const cfg = { ...gameInsertFromSpec(spec).config };
      cfg.sideA = { ...cfg.sideA, teamId: sides[0] };
      cfg.sideB = { ...cfg.sideB, teamId: sides[1] };
      const upd = await supabase.from("games").update({ config: cfg }).eq("id", gameId);
      if (upd.error) return undo(`couldn't link its sides: ${errToText(upd.error)}`);
      lines.push(`Game created: ${spec.name} (${spec.sideA} ${e.sideA.length}, ${spec.sideB} ${e.sideB.length})`);
      continue;
    }

    lines.push(`Game created: ${spec.name}`);
  }
  return { ok: true, lines };
}
