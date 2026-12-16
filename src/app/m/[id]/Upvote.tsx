"use client";

import { useState } from "react";
import { postJson } from "@/components/game/client";
import type { MemeView } from "@/lib/game/types";

export default function Upvote({ meme }: { meme: MemeView }) {
  const [count, setCount] = useState(meme.upvotes);
  const [voted, setVoted] = useState(meme.voted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upvote() {
    setBusy(true);
    setError("");
    try {
      const { state } = await postJson("/api/game/upvote", { memeId: meme.id });
      // The feed only holds the newest memes, so an old one may not be in it.
      setCount(state.memes.find(m => m.id === meme.id)?.upvotes ?? count + 1);
      setVoted(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="btn" onClick={upvote} disabled={busy || voted || meme.mine}>
        {meme.mine ? "Your meme" : voted ? "Upvoted" : "Upvote"} · ▲ {count}
      </button>
      {meme.weakens && !meme.mine && <p className="small">Upvoting this REBEL meme weakens the ruler.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
