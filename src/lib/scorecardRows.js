// How the scorecard on the score screen lays out players who play one ball between them (scramble, alternate shot, the
// team-ball holes of a multi-format round), so their one score is shown once. Pure functions, tested in
// tests/scorecardRows.test.mjs.
//
//   players        [{ id }] in the group
//   sharedOn(id, h) the ids sharing one ball with this player on this hole (just [id] when it is their own ball)
//   scoreOf(id, h)  number | null

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1);
const key = (ids) => [...ids].map(String).sort().join("|");
const sameScore = (ids, h, scoreOf) => ids.every((id) => scoreOf(id, h) === scoreOf(ids[0], h));

/**
 * The card's rows, each { players, team } (team is the same for partners, null for someone on their own). Partners sit next to each other. A team that shares a ball on every hole is one row;
 * anyone who plays their own ball somewhere keeps their own row.
 */
export function cardRows(players, sharedOn, scoreOf) {
  const teamOf = (p) => {
    const h = HOLES.find((n) => sharedOn(p.id, n).length > 1);
    return h ? key(sharedOn(p.id, h)) : key([p.id]);
  };
  const teams = new Map();
  for (const p of players) {
    const k = teamOf(p);
    if (!teams.has(k)) teams.set(k, []);
    teams.get(k).push(p);
  }
  return [...teams.values()].flatMap((team) => {
    const ids = team.map((p) => p.id);
    // (partners whose saved scores differ stay apart, so neither number is hidden)
    const always = team.length > 1 && HOLES.every((h) => key(sharedOn(ids[0], h)) === key(ids) && sameScore(ids, h, scoreOf));
    const id = team.length > 1 ? key(ids) : null;
    return always ? [{ players: team, team: id }] : team.map((p) => ({ players: [p], team: id }));
  });
}

/**
 * How many rows the cell at (row `at`, `holes`) covers: 1 on its own, more when it shows the one score for the rows
 * below as well, 0 when the row above already covers it. `holes` is one hole, or the holes a total adds up.
 */
export function cellSpan(rows, at, holes, sharedOn, scoreOf) {
  const row = rows[at];
  if (row.players.length > 1) return 1;
  const ids = sharedOn(row.players[0].id, holes[0]);
  if (ids.length < 2 || !holes.every((h) => key(sharedOn(ids[0], h)) === key(ids) && sameScore(ids, h, scoreOf))) return 1;
  const where = ids.map((id) => rows.findIndex((r) => r.players.length === 1 && r.players[0].id === id)).sort((a, b) => a - b);
  if (where[0] < 0 || where.some((w, i) => w !== where[0] + i)) return 1;
  return at === where[0] ? where.length : 0;
}
