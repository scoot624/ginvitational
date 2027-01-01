// The one list of tournament options. Each option is ONE entry in SETTINGS below: what it is called, what it is for,
// what it may be set to, what it is when nobody has chosen, and where it is saved. The app reads its defaults and limits
// from here, and the Admin screen draws its controls from here, so the Admin screen, a workbook template and a workbook
// upload can all use the same list later.
//
// To add a setting, add one entry to SETTINGS:
//   key       short unique name, e.g. "showScoreboardClock"
//   label     the text people see next to the control
//   section   the group it belongs to (Event, Handicaps, Games and rounds, Drinking Mode, Printed scorecards, ...)
//   type      "list" (a choice), "number", "text", "date", "yesno", or "image"
//   allowed   list: [{ value, label, description? }]   number: { min, max }   image: its size limits   otherwise: null
//   default   the value used when nothing has been chosen (must be one of the allowed values)
//   note      one line, in plain English, about what it does
//   scope     "event" (every entry is event-wide for now)
//   storage   where it is saved today (describes the existing storage, it does not change it):
//               { kind: "column", column, since }   a column of the app_settings table; `since` is the one-time database
//                                                   change that adds it ("base" = always there)
//               { kind: "json", column, field, since }   a field inside a JSON column of app_settings
//               { kind: "browser", key, onValue?, offValue? }   remembered in this browser only (not shared between devices)
//   aliases   (optional) other names a workbook may use for it, besides its label and key
//   adminSection   (optional) the Admin screen that already shows it. An entry without one appears by itself under
//                  Admin -> More settings, so a new entry needs no screen work.
//
// A setting saved in the browser needs nothing else. One saved with the event needs a database column that exists
// already (or a one-time database change that adds it), which is a separate step from this list.

export const SETTING_TYPES = ["list", "number", "text", "date", "yesno", "image"];
export const SETTING_SCOPES = ["event"];

export const SETTINGS = [
  // ---- Event ----
  {
    key: "eventName",
    label: "Event Name",
    section: "Event",
    type: "text",
    allowed: null,
    default: "The Ginvitational",
    note: "Shown on Home, the top nav, print scorecards, and the browser tab.",
    scope: "event",
    storage: { kind: "column", column: "event_name", since: "base" },
    adminSection: "eventName",
  },
  {
    key: "tagline",
    label: "Tagline",
    section: "Event",
    type: "text",
    allowed: null,
    default: "Drink Good. Play Good. Do Good.",
    note: "Shown on the Home screen under the event name. Leave it blank to show no tagline.",
    scope: "event",
    // never set (null) shows the default; saved blank ("") means no tagline
    storage: { kind: "column", column: "tagline", since: "0010", nullMeansDefault: true },
    adminSection: "tagline",
  },
  {
    key: "logo",
    label: "Logo",
    section: "Event",
    type: "image",
    allowed: { maxFileMb: 8, maxSidePx: 640, minSidePx: 320 },
    default: null, // null = the built-in spool logo
    note: "Your main logo — shown on the Home screen, the printed scorecards, and as the browser tab icon. Any image works; it's resized automatically. A PNG with a transparent background looks best.",
    scope: "event",
    storage: { kind: "column", column: "logo_data", since: "0010" },
    adminSection: "logo",
  },

  // ---- Handicaps ----
  {
    key: "handicapBasis",
    label: "Handicap Basis",
    section: "Handicaps",
    type: "list",
    allowed: [
      { value: "course", label: "Course Handicap", description: "everyone plays off their own handicap." },
      { value: "field_relative", label: "Field-Relative", description: "everyone plays off the lowest handicap among all imported players." },
    ],
    default: "course",
    note: 'Applies to the Leaderboard, print scorecards, and the scorecard popup. A plus handicap now correctly gives strokes back (marked with a "+") instead of being treated as scratch.',
    scope: "event",
    storage: { kind: "column", column: "handicap_basis", since: "base" },
    adminSection: "handicapBasis",
  },

  // ---- Course ----
  {
    key: "hole18",
    label: "18th hole",
    section: "Course",
    type: "list",
    allowed: [
      { value: "upper", label: "Upper", description: "par 5." },
      { value: "lower", label: "Lower", description: "par 4." },
    ],
    default: "upper",
    note: "Which green the tournament plays on 18. The stroke index is 7 either way. Quick Match asks for its own.",
    scope: "event",
    storage: { kind: "column", column: "hole18", since: "0021" },
    adminSection: "hole18",
  },

  // ---- Games and rounds ----
  {
    key: "multiGame",
    label: "Enable multiple games for this event",
    section: "Games and rounds",
    type: "yesno",
    allowed: null,
    default: false,
    note: 'Off by default. Every game below still works — lock/unlock, activate/deactivate, delete — this just hides the "Add Game" builder until you need more than one game running at once.',
    scope: "event",
    storage: { kind: "column", column: "multi_game_enabled", since: "base" },
    adminSection: "games",
  },
  {
    key: "multiRound",
    label: "Enable multiple rounds for this event",
    section: "Games and rounds",
    type: "yesno",
    allowed: null,
    default: false,
    note: "Off by default. This event runs one round, same as always. Turn this on for a 2-day/3-day event — each round gets its own tee sheet import, and the Leaderboard gets an Overall total plus a tab per round.",
    scope: "event",
    storage: { kind: "column", column: "multi_round_enabled", since: "base" },
    adminSection: "rounds",
  },

  // ---- Drinking Mode (these five are saved together in one JSON column) ----
  {
    key: "drinkingEnabled",
    aliases: ["Drinking Mode"],
    label: "Turn on Drinking Mode for this event",
    section: "Drinking Mode",
    type: "yesno",
    allowed: null,
    default: false,
    note: "An optional game for the event: drinks are logged on the Enter Scores screen.",
    scope: "event",
    storage: { kind: "json", column: "drinking", field: "enabled", since: "0014" },
    adminSection: "drinking",
  },
  {
    key: "drinkingVariant",
    label: "Drinking Mode type",
    section: "Drinking Mode",
    type: "list",
    allowed: [
      {
        value: "min",
        label: "Minimum Drinks",
        description: "Each player should reach a minimum by the end of the round. Players who fall short are flagged. Scores are not affected.",
      },
      {
        value: "credit",
        label: "Stroke Credit",
        description: "Each logged drink takes strokes off that player's net score on the hole where it was logged, up to a maximum.",
      },
    ],
    default: "min",
    note: "Minimum Drinks only flags players who fall short; Stroke Credit takes strokes off the net score.",
    scope: "event",
    storage: { kind: "json", column: "drinking", field: "variant", since: "0014" },
    adminSection: "drinking",
  },
  {
    key: "minDrinks",
    label: "Minimum drinks each player should reach",
    section: "Drinking Mode",
    type: "number",
    allowed: { min: 0, max: 99 },
    default: 4,
    note: "The target for Minimum Drinks.",
    scope: "event",
    storage: { kind: "json", column: "drinking", field: "minDrinks", since: "0014" },
    adminSection: "drinking",
  },
  {
    key: "creditPerDrink",
    label: "Strokes removed per drink",
    section: "Drinking Mode",
    type: "number",
    allowed: { min: 1, max: 10 },
    default: 1,
    note: "How many strokes each drink takes off the net score (Stroke Credit).",
    scope: "event",
    storage: { kind: "json", column: "drinking", field: "creditPerDrink", since: "0014" },
    adminSection: "drinking",
  },
  {
    key: "maxDrinks",
    label: "Most drinks that count per player",
    section: "Drinking Mode",
    type: "number",
    allowed: { min: 0, max: 99 },
    default: 3,
    note: "Drinks beyond this number earn no credit (Stroke Credit).",
    scope: "event",
    storage: { kind: "json", column: "drinking", field: "maxDrinks", since: "0014" },
    adminSection: "drinking",
  },

  // ---- Printed scorecards ----
  {
    key: "showQrCode",
    aliases: ["Show QR Code"],
    label: "Show QR code on printed scorecards",
    section: "Printed scorecards",
    type: "yesno",
    allowed: null,
    default: true,
    note: "Prints a QR code that opens Enter Scores for that group. Remembered on the device you print from.",
    scope: "event",
    storage: { kind: "browser", key: "ginv.printQr", onValue: "on", offValue: "off" },
    adminSection: "print",
  },
];

// ------------------------------------------------------------------------------------------------------------------
// Looking things up

const BY_KEY = new Map(SETTINGS.map((s) => [s.key, s]));

/** The entry for a key. A key that isn't in the list is a bug, so it fails loudly instead of returning nothing. */
export function settingFor(key) {
  const s = BY_KEY.get(key);
  if (!s) throw new Error(`settingsRegistry: there is no setting called "${key}".`);
  return s;
}

export const settingDefault = (key) => settingFor(key).default;

/** { min, max } for a number setting. */
export function numberLimits(key) {
  const s = settingFor(key);
  if (s.type !== "number") throw new Error(`settingsRegistry: "${key}" is not a number setting.`);
  return s.allowed;
}

/** The choices of a list setting: [{ value, label, description? }]. */
export function listChoices(key) {
  const s = settingFor(key);
  if (s.type !== "list") throw new Error(`settingsRegistry: "${key}" is not a list setting.`);
  return s.allowed;
}

export const listValues = (key) => listChoices(key).map((c) => c.value);

/** The label of the chosen value of a list setting ("Field-Relative"), or the default's label when it isn't one of the choices. */
export function listLabel(key, value) {
  const choices = listChoices(key);
  return (choices.find((c) => c.value === value) || choices.find((c) => c.value === settingDefault(key))).label;
}

/** The most digits a number setting can take, for limiting what is typed (99 -> 2). */
export const numberDigits = (key) => String(numberLimits(key).max).length;

/** The settings a workbook can set: a plain value (so not the logo image). One saved in the browser is set on the device doing the upload. */
export const workbookSettings = () => SETTINGS.filter((s) => s.scope === "event" && s.type !== "image");

// ------------------------------------------------------------------------------------------------------------------
// The app_settings table

/** Entries saved in a column (or a field of a JSON column) that arrived with a given one-time database change. */
export const columnSettings = (since) => SETTINGS.filter((s) => s.storage.column && s.storage.kind !== "browser" && s.storage.since === since);

/** The column names that arrived with a given one-time database change ("base", "0010", "0014"). */
export function columnsSince(since) {
  const out = [];
  for (const s of columnSettings(since)) if (!out.includes(s.storage.column)) out.push(s.storage.column);
  return out;
}

/** What the app starts with, and falls back to, before (or without) saved settings: the always-present columns at their defaults. */
export function defaultAppSettings() {
  const out = {};
  for (const s of columnSettings("base")) if (s.storage.kind === "column") out[s.storage.column] = s.default;
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// Settings remembered in this browser

/** The saved value of a browser-stored setting; the default when nothing is saved or the browser won't say. */
export function readBrowserSetting(key) {
  const s = settingFor(key);
  if (s.storage.kind !== "browser") throw new Error(`settingsRegistry: "${key}" is not saved in the browser.`);
  try {
    const raw = localStorage.getItem(s.storage.key);
    if (raw == null) return s.default;
    if (s.type === "yesno") return raw === s.storage.offValue ? false : raw === s.storage.onValue ? true : s.default;
    if (s.type === "number") {
      const n = Number(raw);
      return Number.isFinite(n) ? n : s.default;
    }
    return raw;
  } catch {
    return s.default;
  }
}

/** Remembers a browser-stored setting. Quietly does nothing if the browser won't store it (the choice just isn't remembered). */
export function writeBrowserSetting(key, value) {
  const s = settingFor(key);
  if (s.storage.kind !== "browser") throw new Error(`settingsRegistry: "${key}" is not saved in the browser.`);
  try {
    localStorage.setItem(s.storage.key, s.type === "yesno" ? (value ? s.storage.onValue : s.storage.offValue) : String(value));
  } catch {
    /* not remembered */
  }
}

// ------------------------------------------------------------------------------------------------------------------
// Safety check

const REQUIRED = ["key", "label", "section", "type", "default", "note", "scope", "storage"];

/** Problems with a settings list, as plain sentences (an empty list means it is fine). */
export function validateSettings(list) {
  const problems = [];
  const seen = new Set();
  for (const [i, s] of list.entries()) {
    const name = s && s.key ? `"${s.key}"` : `entry #${i + 1}`;
    if (!s || typeof s !== "object") {
      problems.push(`${name} is not a setting entry.`);
      continue;
    }
    for (const f of REQUIRED) if (!(f in s)) problems.push(`${name} is missing "${f}".`);
    if (s.key != null) {
      if (seen.has(s.key)) problems.push(`Two settings share the key "${s.key}".`);
      seen.add(s.key);
    }
    if (!SETTING_TYPES.includes(s.type)) problems.push(`${name} has an unknown type "${s.type}" (use ${SETTING_TYPES.join(", ")}).`);
    if (!SETTING_SCOPES.includes(s.scope)) problems.push(`${name} has an unknown scope "${s.scope}".`);
    if (s.storage && !["column", "json", "browser"].includes(s.storage.kind)) problems.push(`${name} has an unknown storage kind "${s.storage.kind}".`);

    // the default has to be one of the allowed values
    if (s.type === "list") {
      if (!Array.isArray(s.allowed) || s.allowed.length === 0 || s.allowed.some((c) => !c || !("value" in c) || !c.label)) {
        problems.push(`${name} is a list, so "allowed" must be a list of { value, label }.`);
      } else if (!s.allowed.some((c) => c.value === s.default)) {
        problems.push(`${name}: the default "${s.default}" is not one of its choices (${s.allowed.map((c) => c.value).join(", ")}).`);
      }
    } else if (s.type === "number") {
      const a = s.allowed;
      if (!a || !Number.isFinite(a.min) || !Number.isFinite(a.max) || a.min > a.max) {
        problems.push(`${name} is a number, so "allowed" must be { min, max }.`);
      } else if (!Number.isFinite(s.default) || s.default < a.min || s.default > a.max) {
        problems.push(`${name}: the default ${s.default} is outside ${a.min} to ${a.max}.`);
      }
    } else if (s.type === "yesno") {
      if (typeof s.default !== "boolean") problems.push(`${name} is yes/no, so its default must be true or false.`);
    } else if (s.type === "text") {
      if (typeof s.default !== "string") problems.push(`${name} is text, so its default must be text.`);
    } else if (s.type === "date") {
      if (s.default !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(s.default))) problems.push(`${name} is a date, so its default must be like 2026-07-04 (or null).`);
    }
  }
  return problems;
}

// Fails loudly while developing (the Vite dev server shows the error); in the live app it logs instead of taking the page down.
const problems = validateSettings(SETTINGS);
if (problems.length > 0) {
  const message = `The settings list (src/lib/settingsRegistry.js) has a problem:\n- ${problems.join("\n- ")}`;
  const isDev = typeof import.meta !== "undefined" && !!import.meta.env && !!import.meta.env.DEV;
  if (isDev) throw new Error(message);
  console.error(message);
}
