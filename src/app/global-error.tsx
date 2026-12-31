"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#101312", color: "#f1f4ef", fontFamily: "system-ui, sans-serif", padding: "15vh 6vw" }}>
        <h1>Footlander could not start</h1>
        <p>Something failed before the page could be drawn.</p>
        <button type="button" onClick={reset} style={{ padding: "12px 18px", background: "#c8f031", border: 0, borderRadius: 5, fontWeight: 600 }}>
          Try again
        </button>
      </body>
    </html>
  );
}
