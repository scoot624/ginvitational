// Quick Match's page addresses and error reading. Pure functions, no database and no React.

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address a match's link and QR code open. */
export function quickMatchLink(origin, id) {
  return `${String(origin || "").replace(/\/+$/, "")}/?qm=${encodeURIComponent(id)}`;
}

/** The match id in a page address ("?qm="), or null when there isn't a well-formed one. */
export function matchIdFromSearch(search) {
  const raw = new URLSearchParams(search || "").get("qm");
  return raw && ID_RE.test(raw.trim()) ? raw.trim().toLowerCase() : null;
}

/** True when the page address asks for Quick Match at all ("?quick" or "?qm="). */
export function isQuickMatchSearch(search) {
  const p = new URLSearchParams(search || "");
  return p.has("quick") || p.has("qm");
}

/** True when a database error means migration 0016 hasn't been run (the Quick Match functions don't exist yet). */
export function isNotSetUp(error) {
  const text = `${error?.code || ""} ${error?.message || ""}`;
  return /PGRST202|PGRST205|Could not find the (function|table)|42883|function .* does not exist/i.test(text);
}
