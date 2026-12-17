"use client";

import { useState } from "react";
import type { GameState } from "@/lib/game/types";
import { post } from "./client";
import Face from "./Face";

type Props = { me: NonNullable<GameState["me"]>; focus: boolean; onState: (s: GameState) => void; onSkip: () => void };

/** A citizen's one law a day. */
export default function WriteLaw({ me, focus, onState, onSkip }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onState((await post("/api/game/rival", { text })).state);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="card purple write" onSubmit={submit}>
      <div className="byline">
        <Face face={me.face} />
        <h2>Want the throne?</h2>
      </div>
      <label>
        Write the law you would make.
        <textarea
          required
          autoFocus={focus}
          rows={2}
          minLength={3}
          maxLength={120}
          value={text}
          onChange={(e) => setText(e.target.value.replace(/\n/g, " "))}
          placeholder="Every Friday is a day off."
        />
      </label>
      <p className="small">Keep it silly. No politics, religion, real people or groups. One law a day.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn yellow" disabled={busy || text.trim().length < 3}>{busy ? "Sending…" : "Let strangers judge it"}</button>
        <button type="button" className="btn plain" onClick={onSkip}>Not now</button>
      </div>
    </form>
  );
}
