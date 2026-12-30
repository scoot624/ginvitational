// Broadcast cards for MATCH PLAY and the RYDER CUP. The individual engine talks about players and the team engine about
// teams; this one talks about matches ("Able/Cole beat Best/Dunn 3&2") and, for a Ryder Cup, the running Cup score. It reads
// the very same match results the Ryder Cup board shows (lib/matchPlay), so a card can never disagree with the board.
// Pure functions: no React, no network. Tested in tests/matchBroadcast.test.mjs.
//
// Every card has one key built from the game and the match, so two phones (or two checks) can never post the same one.
// A burst (several matches finishing together) becomes ONE card, and the matches inside it are saved as hidden rows so
// they are never announced again later.

import { COPY, LIVE_MS, RARE_MS, baseKind, pickVariant, safeDedupeKey, shortName } from "./broadcastEngine.js";
import { surname } from "./golf.js";
import { computeRyderCup } from "./matchPlay.js";

const FOLD_RESULTS = 2; // two or more matches finishing in the same check become one card
const FOLD_LIVE = 3; // three or more live moments of one kind become one card
const COMEBACK_DOWN = 3; // a side that was this many holes down and has pulled level (or ahead)

const v = (p, one, many) => (p ? many : one);

/** Points as a golfer writes them: 2½, ½, 14. */
export function fmtPts(n) {
  const whole = Math.floor(n);
  return n - whole >= 0.5 ? (whole === 0 ? "½" : `${whole}½`) : String(whole);
}

/** What a side is called on a card: "Able/Cole" for a pair, "Scott J." for one player. */
export function sidePlayersName(players) {
  if (players.length > 1) return players.map((p) => surname(p.name) || shortName(p.name)).join("/");
  return players[0] ? shortName(players[0].name) : "Someone";
}

/** "3&2" or "3 UP" for a finished match. */
function margin(r) {
  const up = Math.abs(r.diff);
  const left = 18 - r.holesPlayed;
  return left > 0 ? `${up}&${left}` : `${up} UP`;
}

const leadOf = (t) => (t.a > t.b ? "a" : t.b > t.a ? "b" : null);

export const MATCH_COPY = {
  win: [
    ({ w, l, m }) => `${w} beat ${l} ${m}.`,
    ({ w, p, l, m }) => `${w} ${v(p, "closes", "close")} out ${l}, ${m}.`,
    ({ w, p, l, m }) => `${w} ${v(p, "takes", "take")} down ${l} ${m}.`,
  ],
  halve: [
    ({ a, b }) => `${a} and ${b} halve their match. Everybody shake hands.`,
    ({ a, b }) => `Nothing between ${a} and ${b}: halved.`,
  ],
  dormie: [
    ({ w, p, l, up, left }) => `${w} ${v(p, "is", "are")} dormie against ${l}: ${up} up with ${left} to play.`,
    ({ w, p, l, up, left }) => `Dormie: ${w} ${v(p, "is", "are")} ${up} up on ${l} with ${left} to play.`,
  ],
  last: [
    ({ a, b }) => `All square going to the last: ${a} against ${b}. Somebody has to blink.`,
    ({ a, b }) => `${a} and ${b} are all square with one to play.`,
  ],
  comeback: [
    ({ w, p, down, state, played }) => `${w} ${v(p, "was", "were")} ${down} down and ${v(p, "has", "have")} ${state} thru ${played}. Never write them off.`,
    ({ w, p, down, state, played }) => `Comeback alert: ${w} ${v(p, "was", "were")} ${down} down, now ${state} thru ${played}.`,
  ],
};

/** How far a side has been behind at its worst in a match, from the hole-by-hole results in play order. */
function worstDeficit(holes, side) {
  let diff = 0;
  let worst = 0;
  for (const h of holes) {
    if (h.result === "a") diff += 1;
    else if (h.result === "b") diff -= 1;
    worst = Math.max(worst, side === "a" ? -diff : diff);
  }
  return worst;
}

/**
 * Candidate cards for ONE match game. ctx:
 *   now, game { id, name, format, config }, label ("" with one game running, else the game's name),
 *   entries[]        the game's matches as the board has them: { match: { id, round_id }, roundId, result, sideA: [players], sideB: [players] }
 *   roundLabels      Map(roundId -> "Saturday") (only worth naming when there is more than one day)
 *   expectedRounds   Set of days that are going to have matches (days with foursomes); the Cup is not over before they all do
 *   lastScoreMs      Map(matchId -> ms its newest score was saved), so an old match never announces itself
 *   messages[]       the saved log, newest first: { id, kind, dedupe_key, created_at }
 *   holeEvents       name aces and eagles here (off when another game already announces them)
 *   roundId, pars[18], roundScores Map(playerId -> { hole: gross }), scoreTimes { "playerId|hole": ms }   (for aces / eagles)
 * Returns { kind, text, dedupe, playerId: null } for planPosts, minus anything already in the log.
 */
export function computeMatchEvents(ctx) {
  const { now, game, label = "", entries, roundLabels = new Map(), expectedRounds = new Set(), lastScoreMs = new Map(), messages = [], holeEvents = false } = ctx;
  const gid = game.id;
  const cfg = game.config || {};
  const isCup = game.format === "ryder_cup";
  const tag = [cfg.sideA?.name || "Side A", cfg.sideB?.name || "Side B"];
  const prefix = label ? `${label}: ` : "";
  const keysSeen = new Set(messages.map((m) => m.dedupe_key));
  const seen = (key) => keysSeen.has(safeDedupeKey(key));
  const countKind = (kind) => messages.filter((m) => baseKind(m.kind) === kind && String(m.dedupe_key).startsWith(`${safeDedupeKey([kind, gid])}|`)).length;

  const infos = entries.map((e) => {
    const last = lastScoreMs.get(e.match.id) || 0;
    return {
      id: e.match.id,
      roundId: e.roundId,
      r: e.result,
      a: e.sideA || [],
      b: e.sideB || [],
      nameA: sidePlayersName(e.sideA || []),
      nameB: sidePlayersName(e.sideB || []),
      type: e.match.match_type,
      plural: [(e.sideA || []).length > 1, (e.sideB || []).length > 1],
      live: now - last <= LIVE_MS,
      fresh: now - last <= RARE_MS,
    };
  });
  const events = [];
  const add = (kind, text, dedupe) => events.push({ kind, text: prefix + text, dedupe, playerId: null });

  // The Cup, as it stands on confirmed (finished) matches
  const roundIds = [...new Set(infos.map((i) => i.roundId))];
  const cup = isCup ? computeRyderCup(infos.map((i) => ({ roundId: i.roundId, result: i.r })), roundIds) : null;
  const overall = cup ? { a: cup.overall.a, b: cup.overall.b } : null;
  const score = (t) => `${fmtPts(Math.max(t.a, t.b))}–${fmtPts(Math.min(t.a, t.b))}`;
  const standing = (t) => {
    const lead = leadOf(t);
    return lead ? `${tag[lead === "a" ? 0 : 1]} lead the Cup ${score(t)}.` : `The Cup is all square at ${fmtPts(t.a)}–${fmtPts(t.b)}.`;
  };
  /** The Cup line after a batch of results: who leads, with a lead change called out. `before` = the score without the batch. */
  const cupLine = (before, after) => {
    const now_ = leadOf(after);
    const was = leadOf(before);
    if (!now_) return was ? `That squares the Cup at ${fmtPts(after.a)}–${fmtPts(after.b)}.` : `The Cup is all square at ${fmtPts(after.a)}–${fmtPts(after.b)}.`;
    const name = tag[now_ === "a" ? 0 : 1];
    if (was === now_ || (!was && before.a + before.b === 0)) return `${name} lead the Cup ${score(after)}.`;
    return `${name} take the Cup lead, ${score(after)}.`;
  };

  // ---------- finished matches (one card each; a burst folds into one) ----------
  const resultText = (i) => {
    const r = i.r;
    const seed = safeDedupeKey(["match_result", gid, i.id]);
    if (r.winner == null) return pickVariant(MATCH_COPY.halve, seed, countKind("match_result"))({ a: i.nameA, b: i.nameB });
    const wa = r.winner === "a";
    const w = wa ? i.nameA : i.nameB;
    const l = wa ? i.nameB : i.nameA;
    const side = isCup ? ` (${tag[wa ? 0 : 1]})` : "";
    return pickVariant(MATCH_COPY.win, seed, countKind("match_result"))({ w: w + side, p: i.plural[wa ? 0 : 1], l, m: margin(r) });
  };
  const resultKey = (i) => ["match_result", gid, i.roundId, i.id];
  const finished = infos.filter((i) => i.r.status === "final" && i.fresh && !seen(resultKey(i)));
  if (finished.length > 0) {
    let after = null;
    let before = null;
    if (overall) {
      after = overall;
      before = { a: overall.a, b: overall.b };
      for (const i of finished) {
        before.a -= i.r.points.a;
        before.b -= i.r.points.b;
      }
    }
    if (finished.length < FOLD_RESULTS) {
      add("match_result", `${resultText(finished[0])}${after ? ` ${cupLine(before, after)}` : ""}`, resultKey(finished[0]));
    } else {
      const items = finished.map((i) => resultText(i).replace(/\.$/, ""));
      const key = ["match_results", gid, ...finished.map((i) => String(i.id).slice(0, 8)).sort()];
      add("match_result", `Results are in: ${items.join("  •  ")}.${after ? ` ${cupLine(before, after)}` : ""}`, key);
      for (const i of finished) events.push({ kind: "hidden_match_result", text: prefix + resultText(i), dedupe: resultKey(i), playerId: null });
    }
  }

  // ---------- live moments: dormie, all square to the last, comebacks ----------
  const live = infos.filter((i) => i.r.status === "in_progress" && i.live);
  const liveCards = { match_dormie: [], match_last: [], match_comeback: [] };
  for (const i of live) {
    const r = i.r;
    const left = 18 - r.holesPlayed;
    if (r.leader && Math.abs(r.diff) === left && left > 0) {
      const key = ["match_dormie", gid, i.roundId, i.id, r.leader];
      const wa = r.leader === "a";
      if (!seen(key)) {
        liveCards.match_dormie.push({
          key,
          text: pickVariant(MATCH_COPY.dormie, safeDedupeKey(key), countKind("match_dormie"))({ w: wa ? i.nameA : i.nameB, p: i.plural[wa ? 0 : 1], l: wa ? i.nameB : i.nameA, up: Math.abs(r.diff), left }),
        });
      }
    }
    if (r.holesPlayed === 17 && r.diff === 0) {
      const key = ["match_last", gid, i.roundId, i.id];
      if (!seen(key)) liveCards.match_last.push({ key, text: pickVariant(MATCH_COPY.last, safeDedupeKey(key), countKind("match_last"))({ a: i.nameA, b: i.nameB }) });
    }
    for (const side of ["a", "b"]) {
      const down = worstDeficit(r.holes, side);
      const mine = side === "a" ? r.diff : -r.diff;
      if (down < COMEBACK_DOWN || mine < 0) continue;
      const key = ["match_comeback", gid, i.roundId, i.id, side];
      if (seen(key)) continue;
      liveCards.match_comeback.push({
        key,
        text: pickVariant(MATCH_COPY.comeback, safeDedupeKey(key), countKind("match_comeback"))({
          w: side === "a" ? i.nameA : i.nameB,
          p: i.plural[side === "a" ? 0 : 1],
          down,
          state: mine === 0 ? "pulled level" : `gone ${mine} up`,
          played: r.holesPlayed,
        }),
      });
    }
  }
  const INTRO = { match_dormie: "Dormie watch:", match_last: "All square with one to play:", match_comeback: "Fightbacks:" };
  for (const [kind, items] of Object.entries(liveCards)) {
    if (items.length === 0) continue;
    if (items.length < FOLD_LIVE) {
      for (const it of items) add(kind, it.text, it.key);
    } else {
      const key = [`${kind}s`, gid, ...items.map((it) => safeDedupeKey(it.key).slice(-12)).sort()];
      add(kind, `${INTRO[kind]} ${items.map((it) => it.text).join("  •  ")}`, key);
      for (const it of items) events.push({ kind: `hidden_${kind}`, text: prefix + it.text, dedupe: it.key, playerId: null });
    }
  }

  // ---------- a day's recap, and the Cup's final (Ryder Cup only) ----------
  if (isCup && infos.length > 0) {
    const bySession = new Map();
    for (const i of infos) bySession.set(i.roundId, [...(bySession.get(i.roundId) || []), i]);
    const expected = new Set([...expectedRounds, ...bySession.keys()]);
    const allExist = [...expected].every((rid) => bySession.has(rid));
    const allFinal = infos.every((i) => i.r.status === "final");
    const newest = Math.max(...infos.map((i) => lastScoreMs.get(i.id) || 0));
    if (allExist && allFinal && now - newest <= RARE_MS) {
      const lead = leadOf(overall);
      const text = lead
        ? `🏆 ${tag[lead === "a" ? 0 : 1]} win the ${game.name}, ${score(overall)}! Congratulations, and commiserations to ${tag[lead === "a" ? 1 : 0]}.`
        : `The ${game.name} ends all square at ${fmtPts(overall.a)}–${fmtPts(overall.b)}. We'll settle it with an on-site tie breaker.`;
      add("match_cup_final", text, ["match_cup_final", gid]);
    } else {
      for (const [rid, list] of bySession) {
        if (!list.every((i) => i.r.status === "final")) continue;
        if (!list.some((i) => i.fresh)) continue;
        const s = cup.sessions.find((x) => x.roundId === rid);
        const name = roundLabels.get(rid);
        const tally = `${name ? `${name} is` : "That's"} in the books: ${tag[0]} ${fmtPts(s.a)}, ${tag[1]} ${fmtPts(s.b)}.`;
        const resultCard = events.find((e) => e.kind === "match_result");
        if (resultCard && finished.some((i) => i.roundId === rid)) {
          // the last match of the day just finished: one card says both, and the recap is saved hidden so it is not posted again
          resultCard.text += ` ${tally}`;
          events.push({ kind: "hidden_match_day", text: prefix + tally, dedupe: ["match_day", gid, rid], playerId: null });
        } else {
          add("match_day", `${tally} ${standing(overall)}`, ["match_day", gid, rid]);
        }
      }
    }
  }

  // ---------- hole in one / eagle, named for the player (only when no other game announces them) ----------
  if (holeEvents) {
    for (const i of infos) {
      if (i.roundId !== ctx.roundId) continue;
      // alternate shot is one ball a side: name the pair, and count each side once
      const sides = i.type === "foursomes" ? [[i.a[0], i.nameA], [i.b[0], i.nameB]] : [...i.a.map((p) => [p, shortName(p.name)]), ...i.b.map((p) => [p, shortName(p.name)])];
      for (const [p, n] of sides) {
        if (!p) continue;
        for (const [hStr, gross] of Object.entries((ctx.roundScores && ctx.roundScores.get(p.id)) || {})) {
          const h = Number(hStr);
          const t = (ctx.scoreTimes || {})[`${p.id}|${h}`];
          if (t == null || now - t > RARE_MS) continue;
          const par = ctx.pars[h - 1];
          if (gross === 1) {
            add("ace", `🎉 HOLE IN ONE: ${n} aced #${h}. Legend.`, ["ace", p.id, h, ctx.roundId]);
          } else if (gross <= par - 2) {
            const key = ["eagle", p.id, h, ctx.roundId];
            const what = par - gross >= 3 ? "an albatross" : "an eagle";
            add("eagle", pickVariant(COPY.eagle, safeDedupeKey(key), messages.filter((m) => baseKind(m.kind) === "eagle").length)({ n, what, gross, par, hole: h }), key);
          }
        }
      }
    }
  }

  return events.filter((e) => !keysSeen.has(safeDedupeKey(e.dedupe)));
}
