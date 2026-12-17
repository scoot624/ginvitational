// QR codes on the printed scorecards, and the "?code=" link they open. Pure functions, no React.

import QRCode from "qrcode";

/** The address a printed QR code opens: the app, with the group's code on the end. */
export function entryLink(origin, code) {
  return `${String(origin || "").replace(/\/+$/, "")}/?code=${encodeURIComponent(String(code || "").trim().toUpperCase())}`;
}

/**
 * The QR code for some text as one SVG path (a unit square per dark module) on a size x size grid, so it can be drawn
 * as crisp vector art that prints sharp. Medium error correction survives a pen mark or a crease.
 */
export function qrPath(text) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let path = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (modules.data[y * n + x]) path += `M${x} ${y}h1v1h-1z`;
    }
  }
  return { size: n, path };
}

/** The tidied code from a page address's "?code=" (capitals and digits only), "" if it is there but empty, null if absent. */
export function codeFromSearch(search) {
  const raw = new URLSearchParams(search || "").get("code");
  return raw == null ? null : raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** The same address with "?code=" taken off (other parts of the address are kept), ready for history.replaceState. */
export function withoutCodeParam(href) {
  const u = new URL(href);
  u.searchParams.delete("code");
  return u.pathname + u.search + u.hash;
}
