import test from "node:test";
import assert from "node:assert/strict";
import {
  forgetMatch, forgetPlayer, loadRecentMatches, loadSavedPlayers, rememberMatch, rememberPlayers,
  QUICK_MATCHES_KEY, QUICK_MATCH_MAX_MS, QUICK_PLAYERS_KEY,
} from "../src/lib/quickStore.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), _m: m };
};
const ID1 = "5b83b35e-643d-44ef-9ec0-9b704a4bb505";
const ID2 = "6c94c46f-754e-55fe-8fd1-ac815b5cc616";
const NOW = 1_800_000_000_000;

test("recent matches: newest first, remembering again moves it to the top, forgetting removes it", () => {
  const storage = memory();
  rememberMatch({ id: ID1, title: "Scott v Dan" }, { now: NOW, storage });
  rememberMatch({ id: ID2, title: "Four-ball" }, { now: NOW + 1000, storage });
  assert.deepEqual(loadRecentMatches({ now: NOW + 2000, storage }).map((m) => m.title), ["Four-ball", "Scott v Dan"]);
  rememberMatch({ id: ID1, title: "Scott v Dan" }, { now: NOW + 3000, storage });
  assert.deepEqual(loadRecentMatches({ now: NOW + 4000, storage }).map((m) => m.id), [ID1, ID2]);
  forgetMatch(ID1, { now: NOW + 5000, storage });
  assert.deepEqual(loadRecentMatches({ now: NOW + 5000, storage }).map((m) => m.id), [ID2]);
});

test("matches older than 3 days are gone (the server deleted them too), and junk is ignored", () => {
  const storage = memory();
  rememberMatch({ id: ID1, title: "Old" }, { now: NOW, storage });
  assert.equal(loadRecentMatches({ now: NOW + QUICK_MATCH_MAX_MS - 1, storage }).length, 1);
  assert.equal(loadRecentMatches({ now: NOW + QUICK_MATCH_MAX_MS + 1, storage }).length, 0);
  rememberMatch({ id: "not-an-id", title: "x" }, { now: NOW, storage });
  assert.equal(loadRecentMatches({ now: NOW, storage }).length, 1);
  storage.setItem(QUICK_MATCHES_KEY, "{broken");
  assert.deepEqual(loadRecentMatches({ now: NOW, storage }), []);
  storage.setItem(QUICK_MATCHES_KEY, JSON.stringify([null, { id: ID1, at: "yesterday" }, 5]));
  assert.deepEqual(loadRecentMatches({ now: NOW, storage }), []);
});

test("only the 10 newest matches are kept", () => {
  const storage = memory();
  for (let i = 0; i < 14; i++) rememberMatch({ id: `5b83b35e-643d-44ef-9ec0-9b704a4bb5${String(i).padStart(2, "0")}`, title: `m${i}` }, { now: NOW + i, storage });
  const list = loadRecentMatches({ now: NOW + 100, storage });
  assert.equal(list.length, 10);
  assert.equal(list[0].title, "m13");
});

test("saved players: newest first, a repeated name keeps one entry with the latest handicap, no duplicates by case", () => {
  const storage = memory();
  rememberPlayers([{ name: "Scott J", handicap: 8 }, { name: "Dan R", handicap: 12 }], { storage });
  rememberPlayers([{ name: "scott j", handicap: 7 }, { name: "Pat", handicap: -2 }], { storage });
  assert.deepEqual(loadSavedPlayers({ storage }), [
    { name: "scott j", handicap: 7 },
    { name: "Pat", handicap: -2 },
    { name: "Dan R", handicap: 12 },
  ]);
  forgetPlayer("DAN R", { storage });
  assert.deepEqual(loadSavedPlayers({ storage }).map((p) => p.name), ["scott j", "Pat"]);
});

test("saved players ignore blanks and bad handicaps, and cap at 16", () => {
  const storage = memory();
  rememberPlayers([{ name: "  ", handicap: 3 }, { name: "Ok", handicap: "x" }, null], { storage });
  assert.deepEqual(loadSavedPlayers({ storage }), []);
  rememberPlayers(Array.from({ length: 20 }, (_, i) => ({ name: `P${i}`, handicap: i })), { storage });
  assert.equal(loadSavedPlayers({ storage }).length, 16);
  storage.setItem(QUICK_PLAYERS_KEY, "nope");
  assert.deepEqual(loadSavedPlayers({ storage }), []);
});

test("blocked storage: everything quietly does nothing", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  rememberMatch({ id: ID1, title: "x" }, { storage: blocked });
  rememberPlayers([{ name: "A", handicap: 1 }], { storage: blocked });
  forgetMatch(ID1, { storage: blocked });
  forgetPlayer("A", { storage: blocked });
  assert.deepEqual(loadRecentMatches({ storage: blocked }), []);
  assert.deepEqual(loadSavedPlayers({ storage: blocked }), []);
});

import { clearCurrentMatch, loadCurrentMatch, loadQuickDraft, saveCurrentMatch, saveQuickDraft, QUICK_CURRENT_MAX_MS } from "../src/lib/quickStore.js";

test("the match you're in: remembered, kept fresh, forgotten on leaving or after 12 hours", () => {
  const storage = memory();
  assert.equal(loadCurrentMatch({ now: NOW, storage }), null);
  saveCurrentMatch(ID1.toUpperCase(), { now: NOW, storage });
  assert.equal(loadCurrentMatch({ now: NOW + 1000, storage }), ID1);
  saveCurrentMatch(ID1, { now: NOW + QUICK_CURRENT_MAX_MS - 1, storage }); // still on screen
  assert.equal(loadCurrentMatch({ now: NOW + QUICK_CURRENT_MAX_MS + 1000, storage }), ID1);
  assert.equal(loadCurrentMatch({ now: NOW + 3 * QUICK_CURRENT_MAX_MS, storage }), null);
  saveCurrentMatch(ID2, { now: NOW, storage });
  clearCurrentMatch(storage);
  assert.equal(loadCurrentMatch({ now: NOW, storage }), null);
  saveCurrentMatch("nonsense", { now: NOW, storage });
  assert.equal(loadCurrentMatch({ now: NOW, storage }), null);
});

test("typed, unsaved scores survive a reload, belong to one match, and junk is dropped", () => {
  const storage = memory();
  saveQuickDraft(ID1, { 4: { 0: "5", 1: "" } }, { storage });
  assert.deepEqual(loadQuickDraft(ID1, { storage }), { 4: { 0: "5", 1: "" } });
  assert.deepEqual(loadQuickDraft(ID2, { storage }), {});
  saveQuickDraft(ID2, {}, { storage }); // another match with nothing typed doesn't wipe it
  assert.deepEqual(loadQuickDraft(ID1, { storage }), { 4: { 0: "5", 1: "" } });
  saveQuickDraft(ID1, {}, { storage }); // saved: nothing left
  assert.deepEqual(loadQuickDraft(ID1, { storage }), {});
  saveQuickDraft(ID1, { 0: { 0: "4" }, 19: { 0: "4" }, 7: { 9: "4", 0: "abc" }, 8: null }, { storage });
  assert.deepEqual(loadQuickDraft(ID1, { storage }), {});
});

test("blocked storage: the current match and drafts quietly do nothing", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  saveCurrentMatch(ID1, { storage: blocked });
  clearCurrentMatch(blocked);
  saveQuickDraft(ID1, { 1: { 0: "4" } }, { storage: blocked });
  assert.equal(loadCurrentMatch({ storage: blocked }), null);
  assert.deepEqual(loadQuickDraft(ID1, { storage: blocked }), {});
});
