import test from "node:test";
import assert from "node:assert/strict";
import { reportVisit } from "../src/lib/usage.js";

const fakeStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test("a phone reports once a day per side, always with the same id", async () => {
  const storage = fakeStorage();
  const sent = [];
  let n = 0;
  const opts = (d) => ({ storage, now: new Date(2026, 5, d, 9), newId: () => `phone-${++n}` });
  const send = async (phone, area) => sent.push([phone, area]) > 0;
  assert.equal(await reportVisit("quick", send, opts(1)), true);
  assert.equal(await reportVisit("quick", send, opts(1)), false);
  assert.equal(await reportVisit("tournament", send, opts(1)), true);
  assert.equal(await reportVisit("quick", send, opts(2)), true);
  assert.deepEqual(sent, [["phone-1", "quick"], ["phone-1", "tournament"], ["phone-1", "quick"]]);
});

test("a failed report is tried again with the same id, and blocked storage is quiet", async () => {
  const storage = fakeStorage();
  const seen = [];
  const send = (ok) => async (phone) => (seen.push(phone), ok);
  assert.equal(await reportVisit("quick", send(false), { storage }), false);
  assert.equal(await reportVisit("quick", send(true), { storage }), true);
  assert.equal(seen[0], seen[1]);
  const blocked = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
  assert.equal(await reportVisit("quick", send(true), { storage: blocked }), false);
});
