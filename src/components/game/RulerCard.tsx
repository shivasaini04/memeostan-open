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

/** Loyalists against rebels: upvotes and newcomers pull the rope. */
function TugOfWar({ state }: { state: GameState }) {
  const { loyal, rebel, needed } = state.sides;
  const share = loyal + rebel ? (100 * loyal) / (loyal + rebel) : 50;
  const more = needed - (rebel - loyal);
  return (
    <div className="tug">
      <p className="tug-row">
        <span>Loyalists {loyal}</span>
        <span>Rebels {rebel}</span>
      </p>
      <div className="meter" role="img" aria-label={`Loyalists ${loyal} points, Rebels ${rebel} points`}>
        <div style={{ width: `${share}%` }} />
      </div>
      <p className="small">
        {state.reign
          ? `${more} more rebel ${more === 1 ? "point" : "points"} and ${state.me?.isRuler ? "you fall" : "the ruler falls"}.`
          : "Today’s two sides."}{" "}
      </p>
      <p className="small">An upvote or a player’s first meme is 1 point. Official memes don’t count.</p>
    </div>
  );
}

export default function RulerCard({ state, now }: { state: GameState; now: number }) {
  const { reign, me } = state;

  if (!reign) {
    return (
      <section className="card purple" aria-labelledby="throne-title">
        <h2 id="throne-title">The throne is empty</h2>
        <p>Most upvoted meme this week takes it.</p>
        <TugOfWar state={state} />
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
      <TugOfWar state={state} />
    </section>
  );
}
