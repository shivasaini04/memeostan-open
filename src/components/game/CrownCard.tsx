"use client";

import { useEffect, useRef, useState } from "react";
import type { GameState } from "@/lib/game/types";
import { postJson } from "./client";
import { useLocalTime } from "./useLocalTime";

/** The first thing a ruler sees. On the day they win it fills the screen. */
export default function CrownCard({ state, onState }: { state: GameState; onState: (s: GameState) => void }) {
  const { nextLaw, yesterday } = state;
  const { day, mustWrite } = state.ruler!;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const deadline = useLocalTime(state.nextLawAt);
  const card = useRef<HTMLElement>(null);

  // Also when the crown arrives while the page is open and scrolled down.
  useEffect(() => card.current?.scrollIntoView({ block: "nearest" }), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onState((await postJson("/api/game/law", { text })).state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={card} className={`card purple crown ${day === 1 && !nextLaw ? "new" : ""}`} aria-labelledby="crown-title">
      <svg viewBox="0 0 64 48" aria-hidden="true"><path d="M6 38 4 10l14 12L32 4l14 18 14-12-2 28zM6 41h52v6H6z" /></svg>
      <h2 id="crown-title">You are the ruler</h2>
      <p className="crown-sub">
        {day === 1 ? "You were picked, and nobody can vote you out today." : `Day ${day} of your rule.`}
      </p>
      {yesterday && <p>Yesterday: {yesterday}</p>}
      {nextLaw ? (
        <p role="status"><strong>Tomorrow’s law is set:</strong> {nextLaw}</p>
      ) : (
        <form onSubmit={submit}>
          <label>
            Write tomorrow’s law
            <input
              required
              minLength={3}
              maxLength={120}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="You must show your partner your phone."
            />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn yellow" disabled={busy}>{busy ? "Making it law…" : "Make it law"}</button>
          <p className="small">
            {mustWrite
              ? `Write it before ${deadline}, or you fall asleep and lose the throne.`
              : "Everyone votes on it tomorrow. If rebels win, you are out."}
          </p>
        </form>
      )}
    </section>
  );
}
