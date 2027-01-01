// The two sides of the homepage: "Play Today" (everyday matches) and "Tournament". Admin can rename the Play Today
// side, give it its own heading and logo (anything left blank uses the default here), and switch which side is the default. Tested in tests/homeViews.test.mjs.

export const PLAY_TODAY_DEFAULTS = {
  tabName: "Play Today",
  heading: "Manufacturers",
  subheading: "Golf & CC",
  footnote: "Everyday matches with friends, not part of the tournament", // the small line at the bottom
  logo: null, // null = show the tournament's logo
  opensFirst: "today", // the default side, set by the button at the top of Admin
  switchedAt: 0, // changes each time that button is pushed, so phones drop the side they had picked before
};
export const PLAY_TODAY_LIMITS = { tabName: 16, heading: 30, subheading: 40, footnote: 80 };
export const HOME_VIEWS = ["today", "tournament"];

export const HOME_VIEW_KEY = "ginvitational_home_view"; // the side this phone last used
export const PLAY_TODAY_KEY = "ginvitational_play_today"; // last loaded settings, so they show at once next time

const text = (v, fallback, max) => {
  const t = typeof v === "string" ? v.trim().slice(0, max) : "";
  return t || fallback;
};

/** The saved column (or nothing) turned into a complete set of settings. */
export function readPlayToday(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  return {
    tabName: text(r.tabName, PLAY_TODAY_DEFAULTS.tabName, PLAY_TODAY_LIMITS.tabName),
    heading: text(r.heading, PLAY_TODAY_DEFAULTS.heading, PLAY_TODAY_LIMITS.heading),
    subheading: text(r.subheading, PLAY_TODAY_DEFAULTS.subheading, PLAY_TODAY_LIMITS.subheading),
    footnote: text(r.footnote, PLAY_TODAY_DEFAULTS.footnote, PLAY_TODAY_LIMITS.footnote),
    logo: typeof r.logo === "string" && r.logo.startsWith("data:image/") ? r.logo : null,
    opensFirst: HOME_VIEWS.includes(r.opensFirst) ? r.opensFirst : PLAY_TODAY_DEFAULTS.opensFirst,
    switchedAt: Number.isFinite(r.switchedAt) && r.switchedAt > 0 ? r.switchedAt : 0,
  };
}

/** What gets saved: only what differs from the defaults, so a blank field stays blank. Null when nothing does. */
export function playTodayToSave(draft) {
  const full = readPlayToday(draft);
  const out = {};
  for (const [k, v] of Object.entries(full)) if (v !== PLAY_TODAY_DEFAULTS[k]) out[k] = v;
  return Object.keys(out).length ? out : null;
}

const store = (storage) => storage || (typeof localStorage === "undefined" ? null : localStorage);

/** The side this phone last tapped, as { view, switchedAt }, or null if it never picked one. */
export function loadHomeView(storage) {
  try {
    const v = JSON.parse(store(storage)?.getItem(HOME_VIEW_KEY) || "null");
    return v && HOME_VIEWS.includes(v.view) ? { view: v.view, switchedAt: v.switchedAt || 0 } : null;
  } catch {
    return null;
  }
}

/** Remembers the side tapped, along with which push of the Admin button it was tapped after. */
export function saveHomeView(view, switchedAt = 0, storage) {
  if (!HOME_VIEWS.includes(view)) return;
  try {
    store(storage)?.setItem(HOME_VIEW_KEY, JSON.stringify({ view, switchedAt }));
  } catch {
    /* not remembered */
  }
}

/** Forgets the phone's own pick, so the side set in Admin shows. */
export function clearHomeView(storage) {
  try {
    store(storage)?.removeItem(HOME_VIEW_KEY);
  } catch {
    /* nothing remembered anyway */
  }
}

/** The side to show: the phone's own pick, unless the Admin button has been pushed since; otherwise the default. */
export function shownHomeView(choice, playToday) {
  return choice && choice.switchedAt === playToday.switchedAt ? choice.view : playToday.opensFirst;
}

/** The settings as last loaded on this phone (the raw column), or null. */
export function loadCachedPlayToday(storage) {
  try {
    const raw = store(storage)?.getItem(PLAY_TODAY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveCachedPlayToday(raw, storage) {
  try {
    if (raw) store(storage)?.setItem(PLAY_TODAY_KEY, JSON.stringify(raw));
    else store(storage)?.removeItem(PLAY_TODAY_KEY);
  } catch {
    /* not remembered */
  }
}
