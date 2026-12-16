"use client";

import { useState } from "react";
import type { GameState } from "@/lib/game/types";

function Flag({ id, state }: { id: string; state: GameState }) {
  const [missing, setMissing] = useState(false);
  const meme = state.memes.find(m => m.id === id);
  // Text-only memes have no picture: fly the words instead.
  const text = meme && !meme.imageUrl ? meme.caption : missing ? "See the winning meme" : null;
  return (
    <a className="flag" href={`/m/${id}`} aria-label="The national flag: the meme that won the throne">
      {text ? (
        <span>{text}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={meme?.imageUrl ?? `/api/meme/${id}/image`} alt={meme?.caption ?? "Winning meme"} onError={() => setMissing(true)} />
      )}
    </a>
  );
}

export default function RulerCard({ state, now }: { state: GameState; now: number }) {
  const { reign, revolution, me } = state;

  if (!reign) {
    return (
      <section className="card purple" aria-labelledby="throne-title">
        <h2 id="throne-title">The throne is empty</h2>
        <p>Most upvoted meme this week takes it.</p>
      </section>
    );
  }

  const days = Math.max(1, Math.ceil((reign.endsAt - now) / 86_400_000));
  const how = { election: "Elected by upvotes", revolution: "Took power in a revolution", founding: "First dictator" }[reign.via];

  return (
    <section className="card purple" aria-labelledby="ruler-title">
      {reign.via === "revolution" && (
        <p className="fallen">The ruler has fallen! Long live {reign.rulerName}.</p>
      )}
      <div className="ruler">
        <div className="ruler-info">
          <p className="label">{me?.isRuler ? "You rule Memeostan" : "Ruler of Memeostan"}</p>
          <h2 id="ruler-title">{reign.rulerName}</h2>
          <p>{how} · {days} {days === 1 ? "day" : "days"} left</p>
        </div>
        {reign.flagMemeId && <Flag key={reign.flagMemeId} id={reign.flagMemeId} state={state} />}
      </div>
      {revolution && (
        <div className="throne">
          <p className="throne-row">
            <span>Throne strength</span>
            <strong>{Math.round(revolution.strength)}%</strong>
          </p>
          <div
            className="meter"
            role="progressbar"
            aria-label="Throne strength"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(revolution.strength)}
          >
            <div style={{ width: `${revolution.strength}%` }} />
          </div>
          <p className="small">
            {revolution.upvotesSoFar} of {revolution.upvotesNeeded} upvotes on guilty memes to start a revolution.
          </p>
        </div>
      )}
    </section>
  );
}
