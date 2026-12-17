"use client";

import { useState } from "react";
import { REACTIONS, type Reaction } from "@/lib/game/types";
import { post } from "./client";

type Props = { id: string; to: string; sent: Reaction | null; onSent: (reaction: Reaction | null) => void };

/** One tap to whoever wrote it. */
export default function Reactions({ id, to, sent, onSent }: Props) {
  const [error, setError] = useState("");
  async function send(emoji: Reaction) {
    setError("");
    onSent(emoji);
    try {
      await post("/api/game/react", { id, emoji });
    } catch (err) {
      onSent(sent);
      setError((err as Error).message);
    }
  }
  return (
    <div className="reactions">
      <span className="small">{sent ? `Sent to ${to}` : `Tell ${to}`}</span>
      {REACTIONS.map((emoji) => (
        <button key={emoji} aria-pressed={sent === emoji} aria-label={`Send ${emoji} to ${to}`} onClick={() => void send(emoji)}>{emoji}</button>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
