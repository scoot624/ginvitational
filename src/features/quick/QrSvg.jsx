// A QR code for some text, drawn as one crisp vector path with a white border around it (the "quiet zone" scanners need).

import { useMemo } from "react";
import { qrPath } from "../../lib/qr";

export function QrSvg({ text, size = 180 }) {
  const qr = useMemo(() => qrPath(text), [text]);
  const pad = 2;
  const box = qr.size + pad * 2;
  return (
    <svg
      role="img"
      aria-label="QR code for this match"
      viewBox={`${-pad} ${-pad} ${box} ${box}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      style={{ background: "#fff", borderRadius: 8, display: "block" }}
    >
      <rect x={-pad} y={-pad} width={box} height={box} fill="#fff" />
      <path d={qr.path} fill="#000" />
    </svg>
  );
}
