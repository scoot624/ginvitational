// Every active game's rows (players in an individual game, teams in a team game), for one round or the Overall total.
// The Leaderboard and the Broadcast both read their standings from here, so their numbers can never disagree.
// Pure functions: no React, no network. Tested in tests/gameResults.test.mjs.

import { ROUND_OVERALL } from "./config.js";
import { buildScoresByPlayer, computeGameRows, mergeGameRowsAcrossRounds } from "./gameCalc.js";

/**
 * The games shown on the Leaderboard: every game that is switched on.
 * (A locked game is still in this list; the Leaderboard puts a passcode in front of it, and the Broadcast stays quiet about it.)
 */
export const activeGamesOf = (games) => (games || []).filter((g) => g.active);

/**
 * Returns [{ game, rows }] for every active game.
 *   ctxBase     { players, teams, teamMembersByTeam, playersById, PARS, STROKE_INDEX, fieldOffset }
 *   roundSelection  a round id, ROUND_OVERALL for the total of every round, or null before the rounds have loaded
 *   rounds, scoresByRoundThenPlayer (Map roundId -> Map playerId -> {hole: gross}), creditByRound (Map roundId -> credit), scores
 */
export function buildGameResults({ games, ctxBase, roundSelection, rounds, scoresByRoundThenPlayer, creditByRound, scores }) {
  const activeGames = activeGamesOf(games);

  if (roundSelection === ROUND_OVERALL) {
    return activeGames.map((game) => {
      const perRoundRows = rounds.map((r) =>
        computeGameRows(game, { ...ctxBase, scoresByPlayer: scoresByRoundThenPlayer.get(r.id) || new Map(), credit: creditByRound.get(r.id) })
      );
      return { game, rows: mergeGameRowsAcrossRounds(perRoundRows) };
    });
  }

  const scoresByPlayer = roundSelection
    ? scoresByRoundThenPlayer.get(roundSelection) || new Map()
    : buildScoresByPlayer(scores); // rounds not loaded yet — fall back to unscoped

  return activeGames.map((game) => ({
    game,
    rows: computeGameRows(game, { ...ctxBase, scoresByPlayer, credit: roundSelection ? creditByRound.get(roundSelection) : undefined }),
  }));
}
