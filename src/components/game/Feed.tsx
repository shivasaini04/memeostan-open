"use client";

import { useState } from "react";
import type { GameState, MemeView } from "@/lib/game/types";
import { decreeLabel, postJson } from "./client";
import ShareButton from "./ShareButton";

function ago(ms: number) {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  return `${Math.floor(m / 1440)}d ago`;
}

function Meme({ meme, now, today, onState }: { meme: MemeView; now: number; today: string; onState: (s: GameState) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upvote() {
    setBusy(true);
    setError("");
    try {
      onState((await postJson("/api/game/upvote", { memeId: meme.id })).state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const count = `${meme.upvotes} ${meme.upvotes === 1 ? "upvote" : "upvotes"}`;
  const label = meme.mine ? `Your meme, ${count}` : meme.voted ? `You upvoted, ${count}` : `Upvote, ${count}`;

  const weakens = meme.weakens && !meme.mine && !meme.voted;
  const { label: decree, old } = decreeLabel(meme, today, now);

  return (
    <li className={old ? "card old" : "card"}>
      <p className="meta">
        <span>
          <strong>{meme.mine ? `${meme.author} (you)` : meme.author}</strong>
          {meme.official && <span className="official">official</span>}
        </span>
        <a href={`/m/${meme.id}`}>{ago(now - meme.createdAt)}</a>
      </p>
      <p className={meme.imageUrl ? "caption" : `caption words ${meme.side === "REBEL" ? "red" : "green"}`}>{meme.caption}</p>
      {meme.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="picture" src={meme.imageUrl} alt={`Meme by ${meme.author}`} loading="lazy" />
      )}
      <p className="small">{decree}: {meme.law}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row spread">
        <span className={`tag ${meme.side === "REBEL" ? "red" : "green"}`}>{meme.side}</span>
        <span className="vote">
          {weakens && <span className="weaken">weaken the ruler</span>}
          <button
            className={`btn ${meme.voted ? "" : "plain"}`}
            onClick={upvote}
            disabled={busy || meme.mine || meme.voted}
            aria-label={weakens ? `${label}, weaken the ruler` : label}
          >
            <span aria-hidden="true">▲ {meme.upvotes}</span>
          </button>
        </span>
      </div>
      {meme.mine && <ShareButton meme={meme} className="btn plain" />}
    </li>
  );
}

export default function Feed({ memes, now, today, onState }: { memes: MemeView[]; now: number; today: string; onState: (s: GameState) => void }) {
  return (
    <section className="column" aria-labelledby="feed-title">
      <h2 id="feed-title" className="feed-title">Today&apos;s memes</h2>
      {memes.length === 0 ? (
        <div className="card">
          <p>No memes yet today. The first one could take the throne.</p>
        </div>
      ) : (
        <ul className="column feed">
          {memes.map(m => <Meme key={m.id} meme={m} now={now} today={today} onState={onState} />)}
        </ul>
      )}
    </section>
  );
}
