"use client";

import { useEffect, useState } from "react";
import type { GameState } from "@/lib/game/types";
import { post } from "./client";
import { Crown } from "./Face";
import { useLocalTime } from "./useLocalTime";

/** The first thing a ruler sees. On the day they win it fills the screen. */
export default function CrownCard({ state, onState }: { state: GameState; onState: (s: GameState) => void }) {
  const { nextLaw, yesterday } = state;
  const { day, mustWrite } = state.ruler!;
  const [text, setText] = useState("");
  const [defence, setDefence] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const deadline = useLocalTime(state.nextLawAt);

  // Also when the crown arrives while the page is open and scrolled down.
  useEffect(() => {
    window.scrollTo({ top: 0 }); // in braces: it returns a promise in new browsers, which React would take for a cleanup
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onState((await post("/api/game/law", { text, defence: defence.trim() })).state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`card purple crown ${nextLaw ? "done" : day === 1 ? "new" : ""}`} aria-labelledby="crown-title">
      <Crown />
      <h2 id="crown-title">You are the ruler</h2>
      <p className="crown-sub">
        {day > 1
          ? `Day ${day} of your rule.`
          : "Nobody can vote you out today."}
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
          <label>
            Defend it in one line, if you like
            <input maxLength={100} value={defence} onChange={(e) => setDefence(e.target.value)} placeholder="If you have nothing to hide, why not?" />
          </label>
          <p className="small">All rebels will try to beat that line.</p>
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
