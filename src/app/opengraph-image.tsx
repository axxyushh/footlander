import { ImageResponse } from "next/og";

export const alt = "Footlander. Beyond The Game.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0e2419", color: "#f1f4ef", position: "relative" }}>
        <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute" }}>
          <path d="M760 0v630M760 135a180 180 0 1 1 0 360 180 180 0 0 1 0-360M1200 150h-170v330h170" fill="none" stroke="#2f9e5c" strokeWidth="4" />
          <path d="M600 500 760 315 900 420" fill="none" stroke="#3aa364" strokeWidth="8" />
          <path d="M900 420 1190 300" stroke="#c8f031" strokeWidth="12" />
          <circle cx="600" cy="500" r="12" fill="#f1f4ef" />
          <circle cx="760" cy="315" r="12" fill="#f1f4ef" />
          <circle cx="900" cy="420" r="20" fill="#c8f031" />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 80px" }}>
          <div style={{ fontSize: 104, fontWeight: 700, letterSpacing: -3 }}>Footlander</div>
          <div style={{ fontSize: 44, color: "#c3ccc6", marginTop: 8 }}>Beyond The Game.</div>
        </div>
      </div>
    ),
    size,
  );
}
