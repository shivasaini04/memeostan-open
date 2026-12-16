"use client";

import { useState } from "react";
import type { GameState, Law } from "@/lib/game/types";
import { postJson } from "./client";

type Props = { nextLaw: Law | null; rulerName: string; onState: (s: GameState) => void };

export default function DecreeForm({ nextLaw, rulerName, onState }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decree(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onState((await postJson("/api/game/decree", { text })).state);
      setText("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // One decree per reign. One left by an overthrown ruler can still be replaced.
  if (nextLaw?.by === rulerName) {
    return (
      <section className="card" aria-labelledby="decree-title">
        <h2 id="decree-title">Your decree is made</h2>
        <p className="notice" role="status">Tomorrow: {nextLaw.text}</p>
      </section>
    );
  }

  return (
    <form className="card" onSubmit={decree} aria-labelledby="decree-title">
      <h2 id="decree-title">Decree for tomorrow</h2>
      {nextLaw && <p className="notice" role="status">Tomorrow: {nextLaw.text}</p>}
      <label>
        Your decree
        <input
          required
          minLength={3}
          maxLength={120}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Confess your laziest crime."
        />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Decreeing…" : "Decree it"}</button>
    </form>
  );
}
