import test from "node:test";
import assert from "node:assert/strict";
import { swipeDirection } from "../src/lib/swipe.js";

const at = (x, y = 300) => ({ x, y });

test("left is next, right is previous", () => {
  assert.equal(swipeDirection(at(300), at(180), 375), "next");
  assert.equal(swipeDirection(at(100), at(220), 375), "prev");
});

test("taps, scrolls and the phone's own edge swipe do nothing", () => {
  assert.equal(swipeDirection(at(200), at(170), 375), null);
  assert.equal(swipeDirection(at(200, 100), at(120, 300), 375), null);
  assert.equal(swipeDirection(at(5), at(200), 375), null);
  assert.equal(swipeDirection(at(370), at(150), 375), null);
  assert.equal(swipeDirection(null, at(150), 375), null);
});
