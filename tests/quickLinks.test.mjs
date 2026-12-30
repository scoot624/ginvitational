import test from "node:test";
import assert from "node:assert/strict";
import { isNotSetUp, isQuickMatchSearch, matchIdFromSearch, quickMatchLink } from "../src/lib/quickLinks.js";

const ID = "5b83b35e-643d-44ef-9ec0-9b704a4bb505";

test("the link a QR code opens, with or without a trailing slash on the address", () => {
  assert.equal(quickMatchLink("https://example.com", ID), `https://example.com/?qm=${ID}`);
  assert.equal(quickMatchLink("https://example.com/", ID), `https://example.com/?qm=${ID}`);
});

test("the match id in an address: only a well-formed one counts", () => {
  assert.equal(matchIdFromSearch(`?qm=${ID}`), ID);
  assert.equal(matchIdFromSearch(`?qm=${ID.toUpperCase()}`), ID);
  assert.equal(matchIdFromSearch(`?x=1&qm=${ID}`), ID);
  for (const bad of ["", "?qm=", "?qm=abc", `?qm=${ID}x`, "?quick=1", null, undefined, "?qm=' or 1=1"]) assert.equal(matchIdFromSearch(bad), null, String(bad));
});

test("an address asks for Quick Match with ?quick or ?qm=, and nothing else does", () => {
  assert.equal(isQuickMatchSearch("?quick"), true);
  assert.equal(isQuickMatchSearch("?quick=1"), true);
  assert.equal(isQuickMatchSearch(`?qm=${ID}`), true);
  assert.equal(isQuickMatchSearch("?code=ABC123"), false);
  assert.equal(isQuickMatchSearch(""), false);
  assert.equal(isQuickMatchSearch(undefined), false);
});

test("recognises 'the database change hasn't been run' and nothing else", () => {
  assert.equal(isNotSetUp({ code: "PGRST202", message: "Could not find the function public.quick_match_get(p_id) in the schema cache" }), true);
  assert.equal(isNotSetUp({ message: "Could not find the function public.quick_match_create" }), true);
  assert.equal(isNotSetUp({ code: "42883", message: "function quick_match_get(uuid) does not exist" }), true);
  assert.equal(isNotSetUp({ message: "Match not found" }), false);
  assert.equal(isNotSetUp({ message: "Failed to fetch" }), false);
  assert.equal(isNotSetUp(null), false);
});
