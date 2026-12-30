// What a phone remembers for Quick Match, on that phone only (nothing about people is kept on the server):
//   matches  the matches this phone started or opened in the last 3 days, so "My recent matches" can reopen them
//   players  names and handicaps typed before, so the next match is a tap, not typing
// Every read and write is wrapped, because storage can be blocked (private browsing, some in-app browsers); when it is,
// each function quietly does nothing and Quick Match works exactly the same, it just forgets. Tested in tests/quickStore.test.mjs.

export const QUICK_MATCHES_KEY = "ginvitational_quick_matches";
export const QUICK_PLAYERS_KEY = "ginvitational_quick_players";
export const QUICK_MATCH_MAX_MS = 3 * 24 * 60 * 60 * 1000; // matches delete themselves on the server after 3 days
const MAX_MATCHES = 10;
const MAX_PLAYERS = 16;

function store(storage) {
  try {
    return storage || globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function readList(key, storage) {
  try {
    const s = store(storage);
    const raw = s ? s.getItem(key) : null;
    const v = raw ? JSON.parse(raw) : null;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeList(key, list, storage) {
  try {
    const s = store(storage);
    if (s) s.setItem(key, JSON.stringify(list));
  } catch {
    /* blocked storage: nothing is remembered */
  }
}

const validId = (id) => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** This phone's recent matches, newest first, without any older than 3 days: [{ id, title, at }]. */
export function loadRecentMatches({ now = Date.now(), storage } = {}) {
  const list = readList(QUICK_MATCHES_KEY, storage)
    .filter((m) => m && validId(m.id) && Number.isFinite(m.at) && now - m.at < QUICK_MATCH_MAX_MS)
    .map((m) => ({ id: m.id.toLowerCase(), title: String(m.title || "Quick match").slice(0, 80), at: m.at }));
  return list.sort((a, b) => b.at - a.at).slice(0, MAX_MATCHES);
}

/** Remembers a match (or moves it to the top, with a fresh time, when it is already there). */
export function rememberMatch({ id, title }, { now = Date.now(), storage } = {}) {
  if (!validId(id)) return;
  const rest = loadRecentMatches({ now, storage }).filter((m) => m.id !== id.toLowerCase());
  writeList(QUICK_MATCHES_KEY, [{ id: id.toLowerCase(), title: String(title || "Quick match").slice(0, 80), at: now }, ...rest].slice(0, MAX_MATCHES), storage);
}

export function forgetMatch(id, { now = Date.now(), storage } = {}) {
  writeList(QUICK_MATCHES_KEY, loadRecentMatches({ now, storage }).filter((m) => m.id !== String(id).toLowerCase()), storage);
}

/** Players typed before, most recently used first: [{ name, handicap }]. */
export function loadSavedPlayers({ storage } = {}) {
  return readList(QUICK_PLAYERS_KEY, storage)
    .filter((p) => p && typeof p.name === "string" && p.name.trim() && Number.isInteger(p.handicap))
    .map((p) => ({ name: p.name.trim().slice(0, 30), handicap: p.handicap }))
    .slice(0, MAX_PLAYERS);
}

/** Remembers the players of a match just started: they go to the front, a repeat name replaces its older entry (new handicap). */
export function rememberPlayers(players, { storage } = {}) {
  const fresh = (players || [])
    .filter((p) => p && typeof p.name === "string" && p.name.trim() && Number.isInteger(p.handicap))
    .map((p) => ({ name: p.name.trim().slice(0, 30), handicap: p.handicap }));
  if (fresh.length === 0) return;
  const seen = new Set();
  const merged = [...fresh, ...loadSavedPlayers({ storage })].filter((p) => {
    const k = p.name.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  writeList(QUICK_PLAYERS_KEY, merged.slice(0, MAX_PLAYERS), storage);
}

/** Removes one remembered player by name. */
export function forgetPlayer(name, { storage } = {}) {
  const k = String(name || "").trim().toLowerCase();
  writeList(QUICK_PLAYERS_KEY, loadSavedPlayers({ storage }).filter((p) => p.name.toLowerCase() !== k), storage);
}
