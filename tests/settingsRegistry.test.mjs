import test from "node:test";
import assert from "node:assert/strict";
import {
  SETTINGS,
  columnsSince,
  defaultAppSettings,
  listChoices,
  listLabel,
  listValues,
  numberDigits,
  numberLimits,
  readBrowserSetting,
  settingDefault,
  settingFor,
  validateSettings,
  writeBrowserSetting,
} from "../src/lib/settingsRegistry.js";
import { DRINKING_DEFAULTS, normalizeDrinking } from "../src/lib/drinks.js";

test("the real settings list passes its own safety check", () => {
  assert.deepEqual(validateSettings(SETTINGS), []);
  assert.equal(SETTINGS.length, 13);
  assert.ok(SETTINGS.every((s) => s.scope === "event"));
});

test("the defaults are exactly what the app used before the list existed", () => {
  assert.equal(settingDefault("eventName"), "The Ginvitational");
  assert.equal(settingDefault("tagline"), "Drink Good. Play Good. Do Good.");
  assert.equal(settingDefault("handicapBasis"), "course");
  assert.equal(settingDefault("hole18"), "upper");
  assert.equal(settingDefault("multiGame"), false);
  assert.equal(settingDefault("multiRound"), false);
  assert.equal(settingDefault("showQrCode"), true);
  assert.deepEqual(DRINKING_DEFAULTS, { enabled: false, variant: "min", minDrinks: 4, creditPerDrink: 1, maxDrinks: 3 });
  assert.deepEqual(defaultAppSettings(), {
    event_name: "The Ginvitational",
    handicap_basis: "course",
    multi_game_enabled: false,
    multi_round_enabled: false,
  });
});

test("the limits are the ones the Drinking Mode code used before", () => {
  assert.deepEqual(numberLimits("minDrinks"), { min: 0, max: 99 });
  assert.deepEqual(numberLimits("creditPerDrink"), { min: 1, max: 10 });
  assert.deepEqual(numberLimits("maxDrinks"), { min: 0, max: 99 });
  assert.equal(numberDigits("minDrinks"), 2);
  assert.equal(numberDigits("creditPerDrink"), 2);
  assert.deepEqual(normalizeDrinking({ minDrinks: 500, creditPerDrink: 0, maxDrinks: -4 }), {
    enabled: false,
    variant: "min",
    minDrinks: 99,
    creditPerDrink: 1,
    maxDrinks: 0,
  });
  assert.equal(normalizeDrinking({ variant: "nonsense" }).variant, "min");
  assert.equal(normalizeDrinking({ variant: "credit" }).variant, "credit");
});

test("lists: choices, values and labels", () => {
  assert.deepEqual(listValues("handicapBasis"), ["course", "field_relative"]);
  assert.deepEqual(listValues("drinkingVariant"), ["min", "credit"]);
  assert.equal(listLabel("handicapBasis", "field_relative"), "Field-Relative");
  assert.equal(listLabel("handicapBasis", "course"), "Course Handicap");
  assert.equal(listLabel("handicapBasis", undefined), "Course Handicap"); // not saved yet = the default
  assert.equal(listChoices("handicapBasis")[0].description, "everyone plays off their own handicap.");
  assert.throws(() => listChoices("eventName"), /not a list/);
  assert.throws(() => settingFor("nope"), /no setting called "nope"/);
});

test("which database columns each one-time change adds", () => {
  assert.deepEqual(columnsSince("base"), ["event_name", "handicap_basis", "multi_game_enabled", "multi_round_enabled"]);
  assert.deepEqual(columnsSince("0010"), ["tagline", "logo_data"]);
  assert.deepEqual(columnsSince("0014"), ["drinking"]);
  assert.deepEqual(columnsSince("0021"), ["hole18"]);
});

test("safety check: two entries sharing a key", () => {
  const a = SETTINGS.find((s) => s.key === "eventName");
  const problems = validateSettings([a, { ...a }]);
  assert.ok(problems.some((p) => /share the key "eventName"/.test(p)));
});

test("safety check: a default that is not allowed", () => {
  const list = settingFor("handicapBasis");
  assert.ok(validateSettings([{ ...list, default: "gross" }]).some((p) => /"gross" is not one of its choices/.test(p)));
  const num = settingFor("minDrinks");
  assert.ok(validateSettings([{ ...num, default: 100 }]).some((p) => /outside 0 to 99/.test(p)));
  assert.ok(validateSettings([{ ...num, allowed: { min: 5, max: 1 } }]).some((p) => /must be \{ min, max \}/.test(p)));
  const yn = settingFor("multiGame");
  assert.ok(validateSettings([{ ...yn, default: "no" }]).some((p) => /true or false/.test(p)));
  const text = settingFor("eventName");
  assert.ok(validateSettings([{ ...text, default: 5 }]).some((p) => /must be text/.test(p)));
});

test("safety check: missing pieces and unknown types", () => {
  const ok = settingFor("eventName");
  const { note: _note, ...noNote } = ok;
  assert.ok(validateSettings([noNote]).some((p) => /missing "note"/.test(p)));
  assert.ok(validateSettings([{ ...ok, type: "colour" }]).some((p) => /unknown type "colour"/.test(p)));
  assert.ok(validateSettings([{ ...ok, scope: "player" }]).some((p) => /unknown scope/.test(p)));
});

test("a made-up setting is just one more entry", () => {
  const extra = {
    key: "testNote",
    label: "A test note",
    section: "Testing",
    type: "text",
    allowed: null,
    default: "hello",
    note: "Only for testing.",
    scope: "event",
    storage: { kind: "browser", key: "ginv.testNote" },
  };
  assert.deepEqual(validateSettings([...SETTINGS, extra]), []);
});

test("browser settings: default when nothing is saved, remembered when it is, safe when the browser refuses", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  assert.equal(readBrowserSetting("showQrCode"), true); // nothing saved: on
  writeBrowserSetting("showQrCode", false);
  assert.equal(store.get("ginv.printQr"), "off"); // the same value the app has always saved
  assert.equal(readBrowserSetting("showQrCode"), false);
  writeBrowserSetting("showQrCode", true);
  assert.equal(store.get("ginv.printQr"), "on");
  assert.equal(readBrowserSetting("showQrCode"), true);
  store.set("ginv.printQr", "junk");
  assert.equal(readBrowserSetting("showQrCode"), true); // anything unexpected: the default
  globalThis.localStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.equal(readBrowserSetting("showQrCode"), true);
  assert.doesNotThrow(() => writeBrowserSetting("showQrCode", false));
  assert.throws(() => readBrowserSetting("eventName"), /not saved in the browser/);
  delete globalThis.localStorage;
});
