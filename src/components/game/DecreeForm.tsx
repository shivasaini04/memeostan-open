"use client";

import { useState } from "react";
import type { GameState, Law, LawKind } from "@/lib/game/types";
import { postJson } from "./client";

const KINDS: Record<LawKind, { option: string; field: string; hint: string }> = {
  ban_word: { option: "Ban a word", field: "Banned word", hint: "2 to 20 letters" },
  require_word: { option: "Require a word", field: "Required word", hint: "2 to 20 letters" },
  max_words: { option: "Limit the number of words", field: "Most words allowed", hint: "1 to 30" },
  no_letter: { option: "Ban a letter", field: "Banned letter", hint: "One letter, a to z" },
};

type Props = { nextLaw: Law | null; rulerName: string; onState: (s: GameState) => void };

export default function DecreeForm({ nextLaw, rulerName, onState }: Props) {
  const [kind, setKind] = useState<LawKind>("ban_word");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decree(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onState((await postJson("/api/game/decree", { kind, value: value.trim().toLowerCase() })).state);
      setValue("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // One decree per reign. A law left by an overthrown ruler can still be replaced.
  if (nextLaw?.by === rulerName) {
    return (
      <section className="card" aria-labelledby="decree-title">
        <h2 id="decree-title">Your law is decreed</h2>
        <p className="notice" role="status">Tomorrow: {nextLaw.text}</p>
      </section>
    );
  }

  const number = kind === "max_words";
  const letter = kind === "no_letter";

  return (
    <form className="card" onSubmit={decree} aria-labelledby="decree-title">
      <h2 id="decree-title">Decree tomorrow’s law</h2>
      {nextLaw && <p className="notice" role="status">Tomorrow: {nextLaw.text}</p>}
      <label>
        Kind of law
        <select value={kind} onChange={e => { setKind(e.target.value as LawKind); setValue(""); setError(""); }}>
          {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.option}</option>)}
        </select>
      </label>
      <label>
        <span>{KINDS[kind].field} <span className="small">({KINDS[kind].hint})</span></span>
        <input
          key={kind}
          required
          value={value}
          onChange={e => setValue(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          {...(number
            ? { type: "number", inputMode: "numeric" as const, min: 1, max: 30 }
            : letter
              ? { type: "text", maxLength: 1, pattern: "[A-Za-z]" }
              : { type: "text", minLength: 2, maxLength: 20, pattern: "[A-Za-z]{2,20}" })}
        />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Decreeing…" : "Make it law"}</button>
    </form>
  );
}
