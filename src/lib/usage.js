// Counts how many phones use the app (Admin > App Use). Each phone makes up a random id for itself and reports in at most
// once a day per side of the app. No names or scores are sent. If the database isn't set up for it (migration 0020), or
// storage is blocked, nothing is counted and nothing else changes. Tested in tests/usage.test.mjs.

export const USAGE_KEY = "ginvitational_usage";

/**
 * area: "quick" | "tournament". send(phone, area) does the reporting and returns true when it worked.
 * Returns true when a visit was reported, false when there was nothing to do or it didn't work.
 */
export async function reportVisit(area, send, { now = new Date(), storage, newId = () => globalThis.crypto.randomUUID() } = {}) {
  try {
    const s = storage || globalThis.localStorage;
    const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    let mine = {};
    try {
      mine = JSON.parse(s.getItem(USAGE_KEY)) || {};
    } catch {
      /* unreadable: start again */
    }
    if (mine[area] === day) return false;
    if (typeof mine.phone !== "string") {
      mine = { phone: newId() };
      s.setItem(USAGE_KEY, JSON.stringify(mine)); // kept even if the report fails, so a retry is the same phone
    }
    if (!(await send(mine.phone, area))) return false;
    s.setItem(USAGE_KEY, JSON.stringify({ ...mine, [area]: day }));
    return true;
  } catch {
    return false;
  }
}
