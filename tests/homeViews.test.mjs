import { test } from "node:test";
import assert from "node:assert/strict";
import { PLAY_TODAY_DEFAULTS, loadCachedPlayToday, loadHomeView, playTodayToSave, readPlayToday, saveCachedPlayToday, saveHomeView, shownHomeView } from "../src/lib/homeViews.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };

test("nothing saved, or junk, gives the defaults", () => {
  for (const raw of [null, undefined, "x", 5, {}, { tabName: "  ", heading: 4, logo: "http://x/y.png", opensFirst: "admin" }]) {
    assert.deepEqual(readPlayToday(raw), PLAY_TODAY_DEFAULTS);
  }
  assert.equal(PLAY_TODAY_DEFAULTS.tabName, "Play Today");
});

test("saved values are used, trimmed and kept short", () => {
  const r = readPlayToday({ tabName: "  Members  ", heading: "H".repeat(50), logo: "data:image/png;base64,AA", opensFirst: "tournament" });
  assert.equal(r.tabName, "Members");
  assert.equal(r.heading.length, 30);
  assert.equal(r.subheading, "Golf & CC");
  assert.equal(r.logo, "data:image/png;base64,AA");
  assert.equal(r.opensFirst, "tournament");
});

test("only what differs from the defaults is saved", () => {
  assert.equal(playTodayToSave({ tabName: "", heading: "Manufacturers", opensFirst: "today" }), null);
  assert.deepEqual(playTodayToSave({ tabName: "Members", subheading: "" }), { tabName: "Members" });
});

test("the phone remembers its side and the last settings; blocked storage does nothing", () => {
  const s = memory();
  assert.equal(loadHomeView(s), null);
  saveHomeView("tournament", 5, s);
  saveHomeView("nonsense", 5, s);
  assert.deepEqual(loadHomeView(s), { view: "tournament", switchedAt: 5 });
  saveCachedPlayToday({ tabName: "Members" }, s);
  assert.deepEqual(loadCachedPlayToday(s), { tabName: "Members" });
  saveCachedPlayToday(null, s);
  assert.equal(loadCachedPlayToday(s), null);
  saveHomeView("today", 0, blocked);
  saveCachedPlayToday({}, blocked);
  assert.equal(loadHomeView(blocked), null);
  assert.equal(loadCachedPlayToday(blocked), null);
});

test("pushing the Admin button moves every phone, and a tap afterwards still wins", () => {
  const before = readPlayToday(null);
  const picked = { view: "today", switchedAt: before.switchedAt };
  assert.equal(shownHomeView(null, before), "today");
  const pushed = readPlayToday({ opensFirst: "tournament", switchedAt: 1000 });
  assert.equal(shownHomeView(picked, pushed), "tournament");
  assert.equal(shownHomeView({ view: "today", switchedAt: 1000 }, pushed), "today");
  const back = readPlayToday({ switchedAt: 2000 });
  assert.equal(shownHomeView({ view: "tournament", switchedAt: 1000 }, back), "today");
  // the push is kept when saved, even once the default is Play Today again
  assert.deepEqual(playTodayToSave(back), { switchedAt: 2000 });
});

test("the line at the bottom can be changed; blank goes back to the usual wording", () => {
  assert.equal(readPlayToday(null).footnote, "Everyday matches with friends, not part of the tournament");
  assert.equal(readPlayToday({ footnote: "  Skins on Friday  " }).footnote, "Skins on Friday");
  assert.equal(readPlayToday({ footnote: "x".repeat(200) }).footnote.length, 80);
  assert.deepEqual(playTodayToSave({ footnote: "Skins on Friday" }), { footnote: "Skins on Friday" });
  assert.equal(playTodayToSave({ footnote: "" }), null);
});
