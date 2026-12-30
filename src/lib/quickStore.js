// What a phone remembers for Quick Match, on that phone only (nothing about people is kept on the server):
//   matches  the matches this phone started or opened in the last 3 days, so "My recent matches" can reopen them
//   players  names and handicaps typed before, so the next match is a tap, not typing
//   current  the match on screen, so a reload or reopening the app goes straight back to it
//   draft    scores typed but not saved yet, so a reload doesn't lose them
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

// ---------------------------------------------------------------- the match you're in

export const QUICK_CURRENT_KEY = "ginvitational_quick_current";
export const QUICK_DRAFT_KEY = "ginvitational_quick_draft";
export const QUICK_CURRENT_MAX_MS = 12 * 60 * 60 * 1000; // since it was last on screen: longer than any round

function readObject(key, storage) {
  try {
    const s = store(storage);
    const raw = s ? s.getItem(key) : null;
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

function remove(key, storage) {
  try {
    const s = store(storage);
    if (s) s.removeItem(key);
  } catch {
    /* blocked storage */
  }
}

/** The match now on screen (called again while it stays there, which keeps it fresh). */
export function saveCurrentMatch(id, { now = Date.now(), storage } = {}) {
  if (validId(id)) writeList(QUICK_CURRENT_KEY, { id: id.toLowerCase(), at: now }, storage);
}

/** The id of the match this phone was in, or null (none, left on purpose, or not looked at for 12 hours). */
export function loadCurrentMatch({ now = Date.now(), storage } = {}) {
  const v = readObject(QUICK_CURRENT_KEY, storage);
  if (!v) return null;
  if (!validId(v.id) || !Number.isFinite(v.at) || now - v.at >= QUICK_CURRENT_MAX_MS) {
    remove(QUICK_CURRENT_KEY, storage);
    return null;
  }
  return v.id.toLowerCase();
}

/** Leaving the match on purpose. */
export function clearCurrentMatch(storage) {
  remove(QUICK_CURRENT_KEY, storage);
}

/** Keeps what is typed and not yet saved: { hole: { playerPosition: "4" } }. Nothing typed removes this match's entry. */
export function saveQuickDraft(id, drafts, { storage } = {}) {
  if (!validId(id)) return;
  if (!drafts || Object.keys(drafts).length === 0) {
    if (readObject(QUICK_DRAFT_KEY, storage)?.id === id.toLowerCase()) remove(QUICK_DRAFT_KEY, storage);
    return;
  }
  writeList(QUICK_DRAFT_KEY, { id: id.toLowerCase(), drafts }, storage);
}

/** This match's typed-but-unsaved scores, or {}. */
export function loadQuickDraft(id, { storage } = {}) {
  const v = readObject(QUICK_DRAFT_KEY, storage);
  if (!v || v.id !== String(id).toLowerCase() || !v.drafts || typeof v.drafts !== "object") return {};
  const clean = {};
  for (const [hole, row] of Object.entries(v.drafts)) {
    if (!(+hole >= 1 && +hole <= 18) || !row || typeof row !== "object") continue;
    const typed = Object.entries(row).filter(([i, s]) => /^[0-3]$/.test(i) && typeof s === "string" && /^\d{0,2}$/.test(s));
    if (typed.length) clean[hole] = Object.fromEntries(typed);
  }
  return clean;
}
