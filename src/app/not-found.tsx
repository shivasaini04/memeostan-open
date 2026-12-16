import type { Metadata } from "next";

export const metadata: Metadata = { title: "Not found · Memeostan" };

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        padding: 24,
        textAlign: "center",
        background: "#17131f",
        color: "#f6f1e4",
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      }}
    >
      <h1 style={{ margin: 0, font: "700 32px Georgia, serif" }}>This page was exiled</h1>
      <p style={{ margin: 0, fontSize: 18 }}>No decree, no meme, nothing here.</p>
      <a
        href="/"
        style={{
          display: "inline-flex",
          alignItems: "center",
          minHeight: 48,
          padding: "0 24px",
          borderRadius: 8,
          background: "#ffd400",
          color: "#17131f",
          fontWeight: 800,
          textDecoration: "none",
        }}
      >
        Back to Memeostan
      </a>
    </main>
  );
}
