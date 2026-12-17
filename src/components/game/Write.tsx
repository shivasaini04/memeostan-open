"use client";

import { useState } from "react";
import type { GameState, LawView, Side } from "@/lib/game/types";
import { buzz, post } from "./client";
import Line from "./Line";
import ReportButton from "./ReportButton";

const MAX = 100;
const drafts = new Map<string, string>(); // what was begun stays, also after a look elsewhere
type Props = { law: LawView; side: Side; day: string; onState: (s: GameState) => void };

/** What the other side says, and a box to beat it. */
export default function Write({ law, side, day, onState }: Props) {
  const theirs = side === "obey" ? "rebel" : "obey";
  const line = law.lines[theirs];
  const draft = `${day} ${law.id} ${side}`;
  const [text, setText] = useState(drafts.get(draft) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { state } = await post("/api/game/comeback", { law: law.id, side, text });
      buzz([20, 40, 20]);
      onState(state);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const left = MAX - [...text].length;
  return (
    <section className="card purple start" aria-label="Your comeback">
      <Line line={line} side={theirs} big />
      <form onSubmit={submit}>
        <textarea
          required
          rows={2}
          maxLength={MAX}
          value={text}
          aria-label="Your comeback"
          placeholder="Your comeback?"
          onChange={(e) => {
            const next = e.target.value.replace(/\n/g, " ");
            drafts.set(draft, next);
            setText(next);
          }}
        />
        <button className="btn yellow" disabled={busy || !text.trim()}>{busy ? "Sending…" : "Beat it"}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row spread">
        <p className="small">{left <= 30 ? `${left} left. ` : ""}Everyone can read this. No politics, religion, groups or real people.</p>
        {line.by && <ReportButton kind="today" id={day} />}
      </div>
    </section>
  );
}
