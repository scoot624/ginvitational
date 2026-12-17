import test from "node:test";
import assert from "node:assert/strict";
import { codeFromSearch, entryLink, qrPath, withoutCodeParam } from "../src/lib/qr.js";

test("entryLink puts the capitalised code on the end of the app address", () => {
  assert.equal(entryLink("https://ginv.example", "ab12cd"), "https://ginv.example/?code=AB12CD");
  assert.equal(entryLink("http://localhost:5173/", "ab12cd"), "http://localhost:5173/?code=AB12CD");
});

test("qrPath draws a square code with dark squares, the same every time", () => {
  const a = qrPath(entryLink("https://ginv.example", "AB12CD"));
  const b = qrPath(entryLink("https://ginv.example", "AB12CD"));
  assert.deepEqual(a, b);
  assert.ok(a.size >= 21 && a.size <= 45);
  assert.ok(a.path.startsWith("M"));
  assert.ok((a.path.match(/M/g) || []).length > a.size * 4);
  assert.notEqual(a.path, qrPath(entryLink("https://ginv.example", "ZZ99ZZ")).path);
});

test("codeFromSearch reads and tidies ?code=, null when there is none", () => {
  assert.equal(codeFromSearch("?code=ab12cd"), "AB12CD");
  assert.equal(codeFromSearch("?x=1&code=ab-12 cd"), "AB12CD");
  assert.equal(codeFromSearch("?code="), "");
  assert.equal(codeFromSearch(""), null);
  assert.equal(codeFromSearch("?other=1"), null);
});

test("withoutCodeParam removes only the code from the address", () => {
  assert.equal(withoutCodeParam("https://ginv.example/?code=AB12CD"), "/");
  assert.equal(withoutCodeParam("https://ginv.example/?a=1&code=AB12CD#x"), "/?a=1#x");
  assert.equal(withoutCodeParam("https://ginv.example/"), "/");
});
