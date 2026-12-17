"use client";

import { useState } from "react";
import { REACTIONS, type LawView, type Reaction, type ReplyView } from "@/lib/game/types";
import { post } from "./client";
import Face from "./Face";

type Change = (change: Partial<LawView>) => void;

/** One tap to the writer of a citizen's law. */
export function Reactions({ law, onChange }: { law: LawView; onChange: Change }) {
  const [error, setError] = useState("");
  if (law.palace || law.mine) return null;

  async function send(emoji: Reaction) {
    const before = law.reaction;
    setError("");
    onChange({ reaction: emoji });
    try {
      await post("/api/game/react", { lawId: law.id, emoji });
    } catch (err) {
      onChange({ reaction: before });
      setError((err as Error).message);
    }
  }

  return (
    <div className="reactions">
      <span className="small">{law.reaction ? `${law.name} sees it` : "React"}</span>
      {REACTIONS.map((emoji) => (
        <button key={emoji} aria-pressed={law.reaction === emoji} aria-label={`Send ${emoji} to ${law.name}`} onClick={() => void send(emoji)}>{emoji}</button>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

/** The newest reply, and a line to answer on the spot. */
export function QuickReply({ law, onChange, onAll }: { law: LawView; onChange: Change; onAll: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { top } = law;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { replies } = await post<{ replies: ReplyView[] }>("/api/game/reply", { lawId: law.id, text });
      onChange({ replies: replies.length, top: replies[replies.length - 1] });
      setText("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="quick">
      {top && (
        <div className="top-reply">
          <Face face={top.face} size={32} />
          <p><strong>{top.mine ? "You" : top.name}</strong> {top.text}</p>
          <button type="button" className="report" onClick={onAll}>{law.replies > 1 ? `All ${law.replies}` : "Open"}</button>
        </div>
      )}
      <form onSubmit={submit}>
        <input required maxLength={140} enterKeyHint="send" aria-label="Reply, for everyone to see" placeholder={top ? "Answer, for everyone to see" : "Be the first to reply"} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" disabled={busy || !text.trim()}>{busy ? "…" : "Send"}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
