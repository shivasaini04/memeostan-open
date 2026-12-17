"use client";

import { useEffect, useRef, useState } from "react";
import type { GameState, Side } from "@/lib/game/types";
import { postJson } from "./client";
import ShareButton from "./ShareButton";
import { useLocalTime } from "./useLocalTime";

function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** What can happen tonight. One text for everyone, whichever side they lean to. */
function Stakes({ me, ruler }: GameState) {
  if (!ruler) {
    return <p><strong>The throne is empty.</strong> Vote either way: one of today’s voters gets it, and it could be you.</p>;
  }
  if (me?.isRuler) return <p>You did not make this law, so nobody can vote you out today.</p>;
  const { name } = ruler;
  if (ruler.atStake) {
    return <p><strong>If rebels win today, {name} is out.</strong> Vote either way: if the ruler falls, the next one could be you.</p>;
  }
  if (ruler.mustWrite) {
    return (
      <p>
        {name} did not make this law and cannot be voted out today, but falls without a law for tomorrow.
        Vote either way: the next ruler could be you.
      </p>
    );
  }
  return <p>{name} did not make this law, so {name} is safe today. When a ruler falls, one of that day’s voters is next.</p>;
}

function Result({ state, focus }: { state: GameState; focus: boolean }) {
  const { split, me, ruler } = state;
  const heading = useRef<HTMLHeadingElement>(null);
  const back = useLocalTime(state.nextLawAt);

  // The button that was tapped is gone, so move on to what replaced it.
  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus]);

  if (!split || !me) return null;
  const title = me.vote
    ? `You ${me.vote === "rebel" ? "rebelled" : "obeyed"} with ${split[me.vote]}%`
    : split.obey + split.rebel
      ? `${split.rebel}% rebel against your law`
      : "No votes on your law yet";

  return (
    <>
      <h2 ref={heading} tabIndex={-1} className="result">{title}</h2>
      <div>
        <div className="split" role="img" aria-label={`Obey ${split.obey}%, Rebel ${split.rebel}%`}>
          <div style={{ width: `${split.obey + split.rebel ? split.obey : 50}%` }} />
        </div>
        <p className="split-row" aria-hidden="true">
          <span>Obey {split.obey}%</span>
          {split.total && <span>{split.total} votes</span>}
          <span>Rebel {split.rebel}%</span>
        </p>
      </div>
      {me.inDraw ? (
        <p className="draw">
          <strong>You are in the draw{ruler ? `: if ${ruler.name} falls, the next ruler could be you.` : " for the empty throne."}</strong>{" "}
          Come back after {back} to see if it’s you.
        </p>
      ) : me.wroteLaw && me.isRuler ? (
        <p className="draw"><strong>If rebels win today, you are out.</strong> Come back after {back} to see.</p>
      ) : (
        <p className="draw">{me.isRuler ? "You are" : `${ruler?.name} is`} safe tonight. Come back after {back} for the next law.</p>
      )}
      <ShareButton what={state} />
    </>
  );
}

export default function VoteCard({ state, now, onState }: { state: GameState; now: number; onState: (s: GameState) => void }) {
  const { law, ruler } = state;
  const [busy, setBusy] = useState<Side | null>(null);
  const [justVoted, setJustVoted] = useState("");
  const [error, setError] = useState("");

  async function vote(side: Side) {
    setBusy(side);
    setError("");
    try {
      onState((await postJson("/api/game/vote", { side })).state);
      setJustVoted(law.day);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card yellow" aria-labelledby="law-title">
      <p className="label">Today’s law of the internet</p>
      <h1 id="law-title" className={[...law.text].length > 60 ? "law long" : "law"}>{law.text}</h1>
      <p>
        {!law.by
          ? "Made by the palace"
          : ruler?.atStake
            ? `Made by ${law.by}, who rules the internet`
            : `Made by ${law.by}`}
      </p>
      {state.split ? (
        <Result state={state} focus={justVoted === law.day} />
      ) : (
        <>
          <div className="choices">
            {(["obey", "rebel"] as const).map((side) => (
              <button key={side} className={`choice ${side}`} disabled={!!busy} onClick={() => void vote(side)}>
                {busy === side ? "…" : side}
              </button>
            ))}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <Stakes {...state} />
        </>
      )}
      <p className="small">Voting ends in <time className="clock">{countdown(state.nextLawAt - now)}</time></p>
    </section>
  );
}
