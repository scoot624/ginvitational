// "Stay signed in": what a phone remembers between page loads, all in one place.
//   session  which foursome (by code) this phone is scoring, and the hole it was on
//   draft    scores typed for the current hole but not saved yet
//   admin    the fact that the Admin PIN was entered correctly (never the PIN itself)
// This is a convenience, not security: the foursome code is a shared access code and the PIN check happens in the browser.
// Every read and write is wrapped, because storage can be blocked (private browsing, some in-app browsers); when it is, each
// function quietly does nothing and the app behaves exactly as it did before. Tested in tests/sessionStore.test.mjs.

export const SESSION_KEY = "ginvitational_session";
export const DRAFT_KEY = "ginvitational_draft";
export const ADMIN_KEY = "ginvitational_admin";
export const SESSION_MAX_MS = 24 * 60 * 60 * 1000; // an old code can't carry over to the next event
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

/** Remembers the foursome and hole. */
export function saveSession({ code, hole }, { now = Date.now(), storage } = {}) {
  if (!code || !holeOk(hole)) return;
  writeJson(SESSION_KEY, { code: String(code).toUpperCase(), hole, at: now }, storage);
}

/** { code, hole } if there is a session less than 24 hours old; otherwise null (and a stale or broken one is thrown away). */
export function loadSession({ now = Date.now(), storage } = {}) {
  const v = readJson(SESSION_KEY, storage);
  if (!v) return null;
  if (typeof v.code !== "string" || v.code.length !== 6 || !holeOk(v.hole) || !fresh(v.at, SESSION_MAX_MS, now)) {
    remove(SESSION_KEY, storage);
    return null;
  }
  return { code: v.code, hole: v.hole };
}

export function clearSession(storage) {
  remove(SESSION_KEY, storage);
}

// ---------------------------------------------------------------- draft (typed, not yet saved)

/** Remembers what is typed in the score boxes: { playerId: "5", ... } for this foursome and hole. Empty boxes are left out. */
export function saveDraft({ code, hole, values }, { now = Date.now(), storage } = {}) {
  if (!code || !holeOk(hole)) return;
  const clean = {};
  for (const [pid, v] of Object.entries(values || {})) {
    const t = String(v ?? "").trim();
    if (/^\d{1,2}$/.test(t)) clean[pid] = t;
  }
  if (Object.keys(clean).length === 0) {
    clearDraft(storage);
    return;
  }
  writeJson(DRAFT_KEY, { code: String(code).toUpperCase(), hole, values: clean, at: now }, storage);
}

/** The typed-but-unsaved values for this foursome and hole ({ playerId: "5" }), or {} if there are none. */
export function loadDraft(code, hole, { now = Date.now(), storage } = {}) {
  const v = readJson(DRAFT_KEY, storage);
  if (!v || typeof v.values !== "object" || v.values === null) return {};
  if (v.code !== String(code || "").toUpperCase() || v.hole !== hole || !fresh(v.at, SESSION_MAX_MS, now)) return {};
  const out = {};
  for (const [pid, t] of Object.entries(v.values)) if (/^\d{1,2}$/.test(String(t))) out[pid] = String(t);
  return out;
}

export function clearDraft(storage) {
  remove(DRAFT_KEY, storage);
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
