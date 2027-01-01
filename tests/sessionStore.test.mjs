import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_KEY,
  ADMIN_MAX_MS,
  SESSION_KEY,
  SESSION_MAX_MS,
  clearAdminUnlocked,
  clearSession,
  expireSession,
  isAdminUnlocked,
  loadSession,
  saveSession,
  setAdminUnlocked,
  setSessionAway,
  touchSession,
} from "../src/lib/sessionStore.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
};
const blocked = () => ({
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
});
const T0 = Date.UTC(2026, 5, 6, 9, 0, 0);
const HOUR = 60 * 60 * 1000;

test("a session is remembered with its hole, code in capitals", () => {
  const storage = memory();
  saveSession({ code: "abc123", hole: 5 }, { now: T0, storage });
  assert.deepEqual(loadSession({ now: T0 + 5 * 60_000, storage }), { code: "ABC123", hole: 5 });
  saveSession({ code: "ABC123", hole: 6 }, { now: T0 + 10 * 60_000, storage }); // the hole moves on
  assert.deepEqual(loadSession({ now: T0 + 11 * 60_000, storage }), { code: "ABC123", hole: 6 });
});

test("a session older than 12 hours is gone, and so is anything malformed", () => {
  const storage = memory();
  saveSession({ code: "ABC123", hole: 5 }, { now: T0, storage });
  assert.deepEqual(loadSession({ now: T0 + SESSION_MAX_MS - 1000, storage }), { code: "ABC123", hole: 5 });
  assert.equal(loadSession({ now: T0 + SESSION_MAX_MS + 1000, storage }), null);
  assert.equal(storage.getItem(SESSION_KEY), null, "a stale session is thrown away");
  for (const junk of ["not json", "{}", JSON.stringify({ code: "AB", hole: 5, at: T0 }), JSON.stringify({ code: "ABC123", hole: 40, at: T0 }), JSON.stringify({ code: "ABC123", hole: 5 })]) {
    storage.setItem(SESSION_KEY, junk);
    assert.equal(loadSession({ now: T0, storage }), null, junk);
  }
  saveSession({ code: "", hole: 5 }, { now: T0, storage });
  saveSession({ code: "ABC123", hole: 0 }, { now: T0, storage });
  assert.equal(storage.getItem(SESSION_KEY), null, "a session with no code or a bad hole is never saved");
});

test("Change Code forgets the session", () => {
  const storage = memory();
  saveSession({ code: "ABC123", hole: 5 }, { now: T0, storage });
  clearSession(storage);
  assert.equal(loadSession({ now: T0, storage }), null);
});

test("the Admin unlock lasts 4 hours, is cleared by Exit Admin, and the PIN is never stored", () => {
  const storage = memory();
  assert.equal(isAdminUnlocked({ now: T0, storage }), false); // nothing saved: locked, as ever
  setAdminUnlocked({ now: T0, storage });
  assert.equal(isAdminUnlocked({ now: T0 + 3 * HOUR, storage }), true);
  assert.equal(isAdminUnlocked({ now: T0 + ADMIN_MAX_MS + 1000, storage }), false);
  assert.equal(storage.getItem(ADMIN_KEY), null, "an expired unlock is thrown away");
  setAdminUnlocked({ now: T0, storage });
  assert.ok(!storage.getItem(ADMIN_KEY).includes("112020"));
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(ADMIN_KEY))).sort(), ["at", "unlocked"]);
  clearAdminUnlocked(storage);
  assert.equal(isAdminUnlocked({ now: T0, storage }), false);
  storage.setItem(ADMIN_KEY, JSON.stringify({ unlocked: "yes", at: T0 }));
  assert.equal(isAdminUnlocked({ now: T0, storage }), false);
});

test("blocked storage: nothing throws and nothing is remembered, so the app behaves as it did before", () => {
  const storage = blocked();
  assert.doesNotThrow(() => {
    saveSession({ code: "ABC123", hole: 5 }, { now: T0, storage });
    clearSession(storage);
    setAdminUnlocked({ now: T0, storage });
    clearAdminUnlocked(storage);
  });
  assert.equal(loadSession({ now: T0, storage }), null);
  assert.equal(isAdminUnlocked({ now: T0, storage }), false);
  // and with no storage object at all (a browser without localStorage)
  assert.equal(loadSession({ now: T0 }), null);
  assert.equal(isAdminUnlocked({ now: T0 }), false);
});

test("only a score (or typing the code) restarts the 12 hours", () => {
  const storage = memory();
  assert.equal(SESSION_MAX_MS, 12 * HOUR);
  saveSession({ code: "ABC123", hole: 5 }, { signIn: true, now: T0, storage });
  saveSession({ code: "ABC123", hole: 6 }, { now: T0 + 11 * HOUR, storage }); // reopened the app, moved a hole
  assert.equal(loadSession({ now: T0 + 13 * HOUR, storage }), null);

  saveSession({ code: "ABC123", hole: 5 }, { signIn: true, now: T0, storage });
  touchSession({ now: T0 + 11 * HOUR, storage }); // a score
  assert.deepEqual(loadSession({ now: T0 + 22 * HOUR, storage }), { code: "ABC123", hole: 5 });
  assert.equal(expireSession({ now: T0 + 22 * HOUR, storage }), false);
  assert.equal(expireSession({ now: T0 + 24 * HOUR, storage }), true);
  assert.equal(expireSession({ now: T0 + 24 * HOUR, storage }), false); // only once
  touchSession({ now: T0 + 24 * HOUR, storage }); // nothing to revive
  assert.equal(loadSession({ now: T0 + 24 * HOUR, storage }), null);
});

test("leaving on purpose keeps the code but says not to jump back in", () => {
  const storage = memory();
  saveSession({ code: "ABC123", hole: 5 }, { signIn: true, now: T0, storage });
  setSessionAway(true, storage);
  assert.deepEqual(loadSession({ now: T0 + HOUR, storage }), { code: "ABC123", hole: 5, away: true });
  saveSession({ code: "ABC123", hole: 6 }, { now: T0 + HOUR, storage });
  assert.equal(loadSession({ now: T0 + HOUR, storage }).away, true);
  setSessionAway(false, storage);
  assert.deepEqual(loadSession({ now: T0 + HOUR, storage }), { code: "ABC123", hole: 6 });
  clearSession(storage);
  setSessionAway(true, storage); // no session: nothing is made up
  assert.equal(storage.getItem(SESSION_KEY), null);
});
