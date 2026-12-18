// Broadcast cards for TEAM games. The individual engine (broadcastEngine.js) talks about players; this one talks about teams.
// It reads the very same rows the Leaderboard shows (lib/gameResults -> lib/gameCalc), so a team's total, the holes that count
// for it and its place always match the Leaderboard, whatever the team size or counting rule. Pure functions, no React, no
// network. Tested in tests/teamBroadcast.test.mjs.
//
// One card per team per moment: every key is built from the game and the team (never a player), so two teammates can't cause
// two cards. Each game remembers on its own, because the saved log is read by game and round.

import { COPY, LIVE_MS, RARE_MS, WAR_WINDOW_MS, baseKind, joinNames, pickVariant, safeDedupeKey } from "./broadcastEngine.js";
import { formatToPar, surname } from "./golf.js";

const MIN_HOLES = 3; // nobody leads (or is last) before 3 counted holes
const MIN_LEADER_TEAMS = 2; // a leader needs someone to lead
const MIN_LAST_TEAMS = 3; // ...and a last place needs a leader and someone in between
const SWING_SPOTS = 2; // a team moving this many places (or more) gets a card
const TOP_N = 5; // "entering the Top 5"
const MAX_NAME = 30; // longer joined names become "Team Johnstone"

// ------------------------------------------------------------------------------------------------------------------
// Names

/**
 * What each team is called on a card: its members' last names, joined with a slash in a fixed (alphabetical) order, such
 * as "Johnstone/Lee". A name over about 30 characters becomes "Team Johnstone" (the first last name), unless another team
 * would then have the same name, in which case both keep the full one. Returns Map(teamId -> name).
 */
export function teamDisplayNames(rows) {
  const full = new Map();
  const short = new Map();
  for (const r of rows) {
    const last = (r.members || []).map((m) => surname(m.name)).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    full.set(r.id, last.join("/") || r.teamName || r.name || "A team");
    short.set(r.id, last.length ? `Team ${last[0]}` : full.get(r.id));
  }
  const names = new Map(rows.map((r) => [r.id, full.get(r.id).length > MAX_NAME ? short.get(r.id) : full.get(r.id)]));
  const uses = new Map();
  for (const n of names.values()) uses.set(n, (uses.get(n) || 0) + 1);
  for (const r of rows) if (uses.get(names.get(r.id)) > 1) names.set(r.id, full.get(r.id));
  return names;
}

/** More than one player on the team (and not the "Team Johnstone" short form): it takes plural verbs. */
export const isPluralTeam = (name, members) => (members || []).length > 1 && !String(name).startsWith("Team ");

/**
 * Each team's best gross on each hole of the round and when it was last posted: Map(teamId -> Map(hole -> { gross, at })).
 * `scoresByPlayer` is Map(playerId -> { hole: gross }); `scoreTimes` is { "playerId|hole": ms }.
 */
export function buildTeamHoleScores(rows, scoresByPlayer, scoreTimes) {
  const out = new Map();
  for (const r of rows) {
    const byHole = new Map();
    for (const m of r.members || []) {
      for (const [hStr, gross] of Object.entries(scoresByPlayer.get(m.id) || {})) {
        const h = Number(hStr);
        const at = scoreTimes[`${m.id}|${h}`] ?? 0;
        const cur = byHole.get(h);
        if (!cur) byHole.set(h, { gross, at });
        else {
          cur.gross = Math.min(cur.gross, gross);
          cur.at = Math.max(cur.at, at);
        }
      }
    }
    out.set(r.id, byHole);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// Copy. `p` is true for a team of more than one player ("take the lead"), false for a one-player team ("takes the lead").

const v = (p, one, many) => (p ? many : one);

export const TEAM_COPY = {
  leader: [
    ({ n, p, score, holes }) => `${n} ${v(p, "grabs", "grab")} the lead at ${score} through ${holes}. Everyone else, take notes.`,
    ({ n, score, holes }) => `New team in front: ${n}, ${score} through ${holes}. The rest of you have some work to do.`,
    ({ n, p, score, holes }) => `${n} ${v(p, "takes", "take")} the top spot. ${score} after ${holes} holes.`,
    ({ n, p, score }) => `The crown has ${p ? "new owners" : "a new owner"}. ${n} ${v(p, "leads", "lead")} at ${score}.`,
    ({ n, p, score }) => `${n} ${v(p, "climbs", "climb")} to the top at ${score}. Look who's in front.`,
  ],
  lex: [
    ({ n, p, score }) => `${n} ${v(p, "takes", "take")} over The LEX at ${score}. Someone check on them.`,
    ({ n, p, score, holes }) => `The LEX has ${p ? "new tenants" : "a new tenant"}: ${n}, ${score} through ${holes}.`,
    ({ n, p }) => `${n} ${v(p, "slides", "slide")} into The LEX. The headcover is on its way.`,
    ({ n, p, score }) => `Last place changes hands. ${n} ${v(p, "wears", "wear")} The LEX at ${score}.`,
    ({ n, p, score }) => `${n} ${v(p, "is", "are")} now holding up the field at ${score}. Somebody has to.`,
  ],
  swingUp: [
    ({ n, p, spots, rank }) => `${n} ${v(p, "rockets", "rocket")} up ${spots} spots to #${rank}!`,
    ({ n, p, spots, rank }) => `Big move: ${n} ${v(p, "jumps", "jump")} ${spots} places to #${rank}.`,
    ({ n, p, spots, rank }) => `${n} ${v(p, "makes", "make")} a charge, up ${spots} to #${rank}.`,
    ({ n, p, spots, rank }) => `${n} ${v(p, "is", "are")} up ${spots} to #${rank}.`,
  ],
  swingDown: [
    ({ n, p, spots, rank }) => `${n} ${v(p, "tumbles", "tumble")} ${spots} spots to #${rank}.`,
    ({ n, p, spots, rank }) => `Ouch: ${n} ${v(p, "drops", "drop")} ${spots} places to #${rank}.`,
    ({ n, p, spots, rank }) => `${n} ${v(p, "slips", "slip")} ${spots} spots to #${rank}. That one stung.`,
    ({ n, p, spots, rank }) => `${n} ${v(p, "is", "are")} down ${spots} to #${rank}.`,
  ],
  top5: [
    ({ n, p, rank }) => `${n} ${v(p, "breaks", "break")} into the Top 5, now #${rank}.`,
    ({ n, p, rank }) => `Top 5 alert: ${n} ${v(p, "moves", "move")} up to #${rank}.`,
    ({ n, p, rank }) => `${n} ${v(p, "crashes", "crash")} the Top 5 party at #${rank}.`,
  ],
  war: [
    ({ a, b }) => `${a} and ${b} keep trading the lead. This is a fight.`,
    () => `The lead has changed hands three times in an hour. Nobody wants to let go.`,
    ({ a, b }) => `Back and forth at the top. ${a} and ${b} are not giving an inch.`,
  ],
  eagle: [
    ({ n, what, hole }) => `🦅 ${n} made ${what} on #${hole}! Put it on the board.`,
    ({ n, gross, par, hole }) => `Eagle alert: ${n} carded a ${gross} on the par ${par} #${hole}.`,
    ({ n, what, hole }) => `${n} just soared on #${hole}: ${what}. 🦅`,
    ({ n, what, hole }) => `Wow. ${n} with ${what} on #${hole}.`,
  ],
};
const ace = ({ n, p, hole }) => `🎉 HOLE IN ONE: ${n} aced #${hole}. Legend${p ? "s" : ""}.`;

// ------------------------------------------------------------------------------------------------------------------
// Events

const teamIdOfKey = (key) => String(key || "").split("|")[3] || null;

/** The first three teams and the last three, never listing a team twice (a small field has no separate "bottom"). */
function standingsLine(ranked, nm) {
  const fmt = (r, place) => `${place}. ${nm(r)} ${formatToPar(r.netToPar)} (thru ${r.holesPlayed})`;
  const topRows = ranked.slice(0, 3);
  const top = topRows.map((r, i) => fmt(r, i + 1)).join("  •  ");
  const bottomRows = ranked.slice(Math.max(topRows.length, ranked.length - 3));
  const bottom = bottomRows.map((r, i) => fmt(r, ranked.length - bottomRows.length + i + 1)).join("  •  ");
  return { top, bottom };
}

/** A recap card's words: leaders and The LEX when the field is big enough for both, otherwise just the standings. */
function recapText(lead, line, templates, key) {
  if (line.bottom) return pickVariant(templates, safeDedupeKey(key), 0)(line);
  return `${lead} Standings: ${line.top}`;
}

/** The champion and LEX cards for a finished team game, with ties named. */
export function buildTeamFinalCards(ranked, nm, eventName) {
  const shots = (n) => `${n} shot${n === 1 ? "" : "s"}`;
  const plural = (r) => isPluralTeam(nm(r), r.members);
  const leadScore = ranked[0].netToPar;
  const leaders = ranked.filter((r) => r.netToPar === leadScore);
  const lexScore = ranked[ranked.length - 1].netToPar;
  const lexGroup = ranked.filter((r) => r.netToPar === lexScore);
  const tieLead = { kind: "team_champion", text: `It's a ${leaders.length}-way tie for the lead: ${joinNames(leaders.map(nm))}. We'll settle the championship with an on-site tie breaker.` };
  if (ranked.length === 1) return [{ kind: "team_champion", text: `Congratulations to ${nm(ranked[0])}, champion${plural(ranked[0]) ? "s" : ""} of ${eventName}!` }];
  if (leaders.length === ranked.length) return [tieLead];

  const cards = [];
  if (leaders.length > 1) cards.push(tieLead);
  else {
    const runnerUp = ranked.find((r) => r.netToPar !== leadScore);
    cards.push({
      kind: "team_champion",
      text: `Congratulations to ${nm(leaders[0])}, champion${plural(leaders[0]) ? "s" : ""} of ${eventName}, winning by ${shots(runnerUp.netToPar - leaders[0].netToPar)}!`,
    });
  }
  if (lexGroup.length > 1) {
    cards.push({ kind: "team_lexfinal", text: `A ${lexGroup.length}-way tie for The LEX: ${joinNames(lexGroup.map(nm))}. We'll settle that one on-site too.` });
  } else {
    const above = [...ranked].reverse().find((r) => r.netToPar !== lexScore);
    cards.push({ kind: "team_lexfinal", text: `And The LEX goes to ${nm(lexGroup[0])}, who lost by ${shots(lexGroup[0].netToPar - above.netToPar)}. Wear it proudly.` });
  }
  return cards;
}

/**
 * Candidate cards for ONE team game. ctx:
 *   now, eventName, roundId, pars[18]
 *   game        { id, name }
 *   label       "" with one game running; the game's name when several are (it starts every card)
 *   rows[]      the game's rows in leaderboard order, exactly as the Leaderboard has them:
 *               { id, teamName?, members: [{ id, name }], holesPlayed, netToPar, displayRank }
 *   holeScores  Map(teamId -> Map(hole -> { gross, at })) for the round (buildTeamHoleScores)
 *   holeEvents  aces and eagles named for the team (off when an individual game announces them already)
 *   prevRanks   Map(teamId -> displayRank a few minutes ago), worked out by the same scoring
 *   fieldTeamIds Set of teams that are playing this round (for the turn / finish recaps)
 *   messages[]  the saved log, newest first: { id, kind, dedupe_key, created_at }
 * Returns { kind, text, dedupe, playerId: null, subject? } for planPosts, minus anything already in the log.
 */
export function computeTeamEvents(ctx) {
  const { now, eventName, roundId, pars, game, label, rows, holeScores, holeEvents, prevRanks, fieldTeamIds, messages } = ctx;
  const played = rows.filter((r) => r.holesPlayed > 0);
  if (played.length === 0) return [];

  const names = teamDisplayNames(rows);
  const nm = (r) => names.get(r.id);
  const plural = (r) => isPluralTeam(nm(r), r.members);
  const nameOfId = (id) => {
    const r = rows.find((x) => x.id === id);
    return r ? nm(r) : "Someone";
  };
  const prefix = label ? `${label}: ` : "";
  const gid = game.id;
  const subject = (r) => `${gid}:${r.id}`;

  const keysSeen = new Set(messages.map((m) => m.dedupe_key));
  // this game's own memory: only its cards, in this round
  const mine = (kind) => messages.filter((m) => baseKind(m.kind) === kind && String(m.dedupe_key).startsWith(`${safeDedupeKey([kind, gid, roundId])}|`));
  const countKind = (kind) => mine(kind).length;

  let lastScoreMs = 0;
  for (const byHole of holeScores.values()) for (const { at } of byHole.values()) lastScoreMs = Math.max(lastScoreMs, at);
  const live = now - lastScoreMs <= LIVE_MS;
  const rare = now - lastScoreMs <= RARE_MS;

  const events = [];
  const add = (kind, text, dedupe, extra = {}) => events.push({ kind, text: prefix + text, dedupe, playerId: null, ...extra });

  // ---------- hole in one / eagle (named for the team; a team ball only counts once however many teammates posted it) ----------
  if (holeEvents) {
    for (const r of played) {
      for (const [h, { gross, at }] of holeScores.get(r.id) || []) {
        if (now - at > RARE_MS) continue;
        const par = pars[h - 1];
        const n = nm(r);
        if (gross === 1) {
          add("ace", ace({ n, p: plural(r), hole: h }), ["ace", "team", gid, r.id, h, roundId]);
        } else if (gross <= par - 2) {
          const key = ["eagle", "team", gid, r.id, h, roundId];
          const what = par - gross >= 3 ? "an albatross" : "an eagle";
          add("eagle", pickVariant(TEAM_COPY.eagle, safeDedupeKey(key), countKind("eagle"))({ n, what, gross, par, hole: h }), key);
        }
      }
    }
  }

  if (live) {
    // ---------- new leader / new last place (compared with this game's saved log) ----------
    let pendingLeader = null;
    const top = played.filter((r) => r.displayRank === 1);
    if (played.length >= MIN_LEADER_TEAMS && top.every((r) => r.holesPlayed >= MIN_HOLES)) {
      const last = mine("team_leader")[0];
      const lastTeam = last ? teamIdOfKey(last.dedupe_key) : null;
      if (!last || !top.some((r) => r.id === lastTeam)) {
        const r = top[0];
        const key = ["team_leader", gid, roundId, r.id, last ? last.id : "first"];
        const text = pickVariant(TEAM_COPY.leader, safeDedupeKey(key), countKind("team_leader"))({ n: nm(r), p: plural(r), score: formatToPar(r.netToPar), holes: r.holesPlayed });
        pendingLeader = { teamId: r.id };
        add("team_leader", text, key, { subject: subject(r) });
      }
    }

    const maxRank = Math.max(...played.map((r) => r.displayRank));
    const bottom = played.filter((r) => r.displayRank === maxRank);
    if (played.length >= MIN_LAST_TEAMS && !bottom.some((r) => r.displayRank === 1) && bottom.every((r) => r.holesPlayed >= MIN_HOLES)) {
      const last = mine("team_lex")[0];
      const lastTeam = last ? teamIdOfKey(last.dedupe_key) : null;
      if (!last || !bottom.some((r) => r.id === lastTeam)) {
        const r = bottom[0];
        const key = ["team_lex", gid, roundId, r.id, last ? last.id : "first"];
        const text = pickVariant(TEAM_COPY.lex, safeDedupeKey(key), countKind("team_lex"))({ n: nm(r), p: plural(r), score: formatToPar(r.netToPar), holes: r.holesPlayed });
        add("team_lex", text, key, { subject: subject(r) });
      }
    }

    // ---------- lead-change war: 3+ leader changes within an hour ----------
    const recentLeaders = mine("team_leader").filter((m) => now - new Date(m.created_at).getTime() <= WAR_WINDOW_MS);
    const warRecent = mine("team_war").some((m) => now - new Date(m.created_at).getTime() <= WAR_WINDOW_MS);
    if (recentLeaders.length + (pendingLeader ? 1 : 0) >= 3 && !warRecent) {
      const ids = [];
      if (pendingLeader) ids.push(pendingLeader.teamId);
      for (const m of recentLeaders) if (!ids.includes(teamIdOfKey(m.dedupe_key))) ids.push(teamIdOfKey(m.dedupe_key));
      if (ids.length >= 2) {
        const key = ["team_war", gid, roundId, recentLeaders[0] ? recentLeaders[0].id : "first"];
        add("team_war", pickVariant(TEAM_COPY.war, safeDedupeKey(key), countKind("team_war"))({ a: nameOfId(ids[0]), b: nameOfId(ids[1]) }), key);
      }
    }

    // ---------- entering the Top 5, and moving 2 or more places (compared with standings a few minutes ago) ----------
    if (prevRanks) {
      for (const r of played) {
        const was = prevRanks.get(r.id);
        if (was == null || r.holesPlayed < MIN_HOLES) continue;
        const p = plural(r);
        if (played.length > TOP_N && was > TOP_N && r.displayRank <= TOP_N) {
          const key = ["team_top5", gid, roundId, r.id, was, r.displayRank];
          add("team_top5", pickVariant(TEAM_COPY.top5, safeDedupeKey(key), countKind("team_top5"))({ n: nm(r), p, rank: r.displayRank }), key, { subject: subject(r) });
          continue;
        }
        const delta = was - r.displayRank;
        if (Math.abs(delta) < SWING_SPOTS) continue;
        const key = ["team_swing", gid, roundId, r.id, was, r.displayRank];
        const copy = delta > 0 ? TEAM_COPY.swingUp : TEAM_COPY.swingDown;
        add("team_swing", pickVariant(copy, safeDedupeKey(key), countKind("team_swing"))({ n: nm(r), p, spots: Math.abs(delta), rank: r.displayRank }), key, { subject: subject(r) });
      }
    }
  }

  // ---------- field-progress recaps + final results ----------
  if (rare && fieldTeamIds && fieldTeamIds.size > 0) {
    const field = rows.filter((r) => fieldTeamIds.has(r.id));
    if (field.length > 0) {
      const turnPct = field.filter((r) => r.holesPlayed >= 9).length / field.length;
      const finishPct = field.filter((r) => r.holesPlayed >= 18).length / field.length;
      const line = standingsLine(played, nm);
      if (turnPct >= 0.5) {
        const key = ["team_milestone", gid, "half_turn", roundId];
        add("team_recap", recapText("The field is making the turn.", line, COPY.turn, key), key);
      }
      if (finishPct >= 0.5) {
        const key = ["team_milestone", gid, "half_finish", roundId];
        add("team_recap", recapText("Scorecards are coming in.", line, COPY.half, key), key);
      }
      if (finishPct >= 1) {
        for (const c of buildTeamFinalCards(played, nm, eventName)) add(c.kind, c.text, [`final_${c.kind}`, gid, roundId]);
      }
    }
  }

  return events.filter((e) => !keysSeen.has(safeDedupeKey(e.dedupe)));
}
