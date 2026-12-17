// The QR block on a printed scorecard: the code, "Scan to enter scores", and the written code underneath that
// for typing by hand. Laid out as a row (QR on the left, the two lines of text to its right) so it is no taller than the QR itself.

import { useMemo } from "react";
import { entryLink, qrPath } from "../../lib/qr";

const MARGIN = 2; // white border around the code, in QR squares (the paper around the card is white too)

export function QrBlock({ code, size = 56 }) {
  const qr = useMemo(() => qrPath(entryLink(window.location.origin, code)), [code]);
  const span = qr.size + MARGIN * 2;
  return (
    <div style={{ flex: "none", display: "flex", alignItems: "center", gap: 6, color: "#000" }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${span} ${span}`}
        shapeRendering="crispEdges"
        role="img"
        aria-label={`QR code that opens Enter Scores for group code ${code}`}
        style={{ display: "block", flex: "none", background: "#fff" }}
      >
        <rect width={span} height={span} fill="#fff" />
        <path d={qr.path} transform={`translate(${MARGIN} ${MARGIN})`} fill="#000" />
      </svg>
      <div style={{ whiteSpace: "nowrap" }}>
        <div style={{ fontSize: 8, lineHeight: 1.2 }}>Scan to enter scores</div>
        <div
          style={{
            fontSize: 13,
            lineHeight: 1.2,
            fontWeight: 800,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          }}
        >
          Code: {code}
        </div>
      </div>
    </div>
  );
}
