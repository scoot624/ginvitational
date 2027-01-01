// "Stay signed in": what a phone remembers between page loads, all in one place.
//   session  which foursome (by code) this phone is scoring, and the hole it was on
//   admin    the fact that the Admin PIN was entered correctly (never the PIN itself)
// This is a convenience, not security: the foursome code is a shared access code and the PIN check happens in the browser.
// Every read and write is wrapped, because storage can be blocked (private browsing, some in-app browsers); when it is, each
// function quietly does nothing and the app behaves exactly as it did before. Tested in tests/sessionStore.test.mjs.

export const SESSION_KEY = "ginvitational_session";
export const ADMIN_KEY = "ginvitational_admin";
export const SESSION_MAX_MS = 12 * 60 * 60 * 1000; // from the last score entered here, or from typing the code
export const ADMIN_MAX_MS = 4 * 60 * 60 * 1000;

/** The browser's storage, or null when it isn't available. `storage` is only passed in by tests. */
function store(storage) {
  try {
    return storage || globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function readJson(key, storage) {
  try {
    const s = store(storage);
    const raw = s ? s.getItem(key) : null;
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value, storage) {
  try {
    const s = store(storage);
    if (s) s.setItem(key, JSON.stringify(value));
  } catch {
    /* blocked storage: nothing is remembered */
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

const fresh = (at, maxMs, now) => Number.isFinite(at) && at <= now + 60_000 && now - at < maxMs; // (a clock a minute ahead is fine)
const holeOk = (h) => Number.isInteger(h) && h >= 1 && h <= 18;

// ---------------------------------------------------------------- session

/**
 * Remembers the foursome and hole. The 12 hours start again only on signing in (`signIn`: the code was typed or scanned);
 * reopening the app or moving between holes keeps the time it already had.
 */
export function saveSession({ code, hole }, { signIn = false, now = Date.now(), storage } = {}) {
  if (!code || !holeOk(hole)) return;
  const upper = String(code).toUpperCase();
  const old = signIn ? null : readJson(SESSION_KEY, storage);
  const same = !!old && old.code === upper && Number.isFinite(old.at);
  writeJson(SESSION_KEY, { code: upper, hole, at: same ? old.at : now, ...(same && old.away ? { away: true } : {}) }, storage);
}

/** A score was entered: the 12 hours start again. A session that has already run out stays run out. */
export function touchSession({ now = Date.now(), storage } = {}) {
  const v = readJson(SESSION_KEY, storage);
  if (v && fresh(v.at, SESSION_MAX_MS, now)) writeJson(SESSION_KEY, { ...v, at: now }, storage);
}

/** Left on purpose (Home, or a quick match): opening the app no longer jumps back in, though the code is still remembered. */
export function setSessionAway(away, storage) {
  const v = readJson(SESSION_KEY, storage);
  if (v && !!v.away !== away) writeJson(SESSION_KEY, { ...v, away: away || undefined }, storage);
}

/** True if a session has just run out (it is forgotten as this answers). */
export function expireSession({ now = Date.now(), storage } = {}) {
  const v = readJson(SESSION_KEY, storage);
  if (!v || fresh(v.at, SESSION_MAX_MS, now)) return false;
  remove(SESSION_KEY, storage);
  return true;
}

/** { code, hole, away? } if the session is still good; otherwise null (and a stale or broken one is thrown away). */
export function loadSession({ now = Date.now(), storage } = {}) {
  const v = readJson(SESSION_KEY, storage);
  if (!v) return null;
  if (typeof v.code !== "string" || v.code.length !== 6 || !holeOk(v.hole) || !fresh(v.at, SESSION_MAX_MS, now)) {
    remove(SESSION_KEY, storage);
    return null;
  }
  return { code: v.code, hole: v.hole, ...(v.away ? { away: true } : {}) };
}

export function clearSession(storage) {
  remove(SESSION_KEY, storage);
}

// ---------------------------------------------------------------- admin unlock

/** Remembers that the PIN was entered correctly. Only that fact and when: never the PIN. */
export function setAdminUnlocked({ now = Date.now(), storage } = {}) {
  writeJson(ADMIN_KEY, { unlocked: true, at: now }, storage);
}

/** True if Admin was unlocked on this device less than 4 hours ago. */
export function isAdminUnlocked({ now = Date.now(), storage } = {}) {
  const v = readJson(ADMIN_KEY, storage);
  if (!v) return false;
  if (v.unlocked !== true || !fresh(v.at, ADMIN_MAX_MS, now)) {
    remove(ADMIN_KEY, storage);
    return false;
  }
  return true;
}

export function clearAdminUnlocked(storage) {
  remove(ADMIN_KEY, storage);
}
