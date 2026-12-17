"use client";

import { useEffect, useRef, useState } from "react";
import type { GameState, Side } from "@/lib/game/types";
import { buzz, post, shareToday } from "./client";
import Face from "./Face";
import ReportButton from "./ReportButton";
import ShareButton from "./ShareButton";
import { useLocalTime } from "./useLocalTime";

function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** What can happen when voting ends. One text for everyone, whichever side they lean to. */
function Stakes({ me, ruler }: GameState) {
  if (!ruler) return <p><strong>The throne is empty.</strong> Today’s funniest comeback takes it.</p>;
  if (me?.isRuler) return <p>You did not make this law, so nobody can vote you out today.</p>;
  if (ruler.atStake) return <p><strong>If rebels win today, {ruler.name} is out</strong> and the funniest rebel rules.</p>;
  if (ruler.mustWrite) {
    return <p>{ruler.name} did not make this law, so only falls without one for tomorrow. Then the funniest citizen rules.</p>;
  }
  return <p>{ruler.name} did not make this law and is safe today.</p>;
}

/** What to come back for, once there is nothing left to vote on. */
function Next({ law, me, ruler, nextLawAt }: GameState) {
  const back = `Come back in this same browser after ${useLocalTime(nextLawAt)}`;
  if (me?.isRuler) {
    return <p><strong>{law.mine ? "If rebels win today, you are out." : "Nobody can vote you out today."}</strong> {back} to see.</p>;
  }
  if (ruler && !ruler.atStake && !ruler.mustWrite) return <p>{ruler.name} is safe today. {back} for the next law.</p>;
  return (
    <p>
      {ruler?.atStake
        ? `If rebels win, ${ruler.name} is out, and the funniest rebel rules.`
        : ruler ? `If ${ruler.name} falls asleep, the funniest citizen rules.` : "The funniest citizen takes the empty throne."}{" "}
      {back} to see who rules.
    </p>
  );
}

const title = ({ split, me, first }: GameState) =>
  me?.vote
    ? first ? `You are the first to ${me.vote} today` : `${split![me.vote]}% ${me.vote === "rebel" ? "rebelled" : "obeyed"} with you`
    : split!.obey + split!.rebel
      ? `${split!.rebel}% rebel against your law`
      : "No votes on your law yet";

const Bar = ({ split, thin }: { split: NonNullable<GameState["split"]>; thin?: boolean }) => (
  <div className={thin ? "split thin" : "split"} role="img" aria-label={`Obey ${split.obey}%, Rebel ${split.rebel}%`}>
    <div style={{ width: `${split.obey + split.rebel ? split.obey : 50}%` }} />
  </div>
);

/** Right after the vote, at full size: the stamp, and how the country votes. */
function Reveal({ state, focus }: { state: GameState; focus: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that was tapped is gone, so move on to what replaced it.
  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus]);
  const split = state.split!;
  const vote = state.me?.vote;
  return (
    <section className="card yellow reveal">
      <p className="topic">{state.law.text}</p>
      <div className="row">
        {vote && <p className={`stamp ${vote}`}>{vote === "obey" ? "Obeyed" : "Rebelled"}</p>}
        <h1 ref={heading} tabIndex={-1} className="result">{title(state)}</h1>
      </div>
      <Bar split={split} />
    </section>
  );
}

/** After that, today's law is one slim line. */
function Line({ state, onOpen }: { state: GameState; onOpen: () => void }) {
  return (
    <button className="slim yellow today" aria-expanded={false} onClick={onOpen}>
      <span className="clip">{state.law.text}</span>
      <strong role="status">{title(state)}</strong>
      <Bar split={state.split!} thin />
      <span aria-hidden="true">▾</span>
    </button>
  );
}

function Result({ state }: { state: GameState }) {
  const split = state.split!;
  return (
    <>
      <h2 className="result">{title(state)}</h2>
      <div>
        <Bar split={split} />
        <p className="split-row" aria-hidden="true">
          <span>Obey {split.obey}%</span>
          {split.total && <span>{split.total} votes</span>}
          <span>Rebel {split.rebel}%</span>
        </p>
      </div>
      <div className="small"><Next {...state} /></div>
    </>
  );
}

export default function VoteCard({ state, now, reveal, onState }: { state: GameState; now: number; reveal: boolean; onState: (s: GameState) => void }) {
  const { law, ruler, split } = state;
  const [busy, setBusy] = useState<Side | null>(null);
  const [justVoted, setJustVoted] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  async function vote(side: Side) {
    setBusy(side);
    setError("");
    try {
      onState((await post("/api/game/vote", { side })).state);
      setJustVoted(law.day);
      buzz(side === "obey" ? 20 : [15, 40, 25]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const clock = <time className="clock">{countdown(state.nextLawAt - now)}</time>;
  if (split && reveal) return <Reveal state={state} focus={justVoted === law.day} />;
  if (split && !open) return <Line state={state} onOpen={() => setOpen(true)} />;
  return (
    <section className={`card yellow ${split ? "voted" : ""}`} aria-labelledby="law-title">
      <div className="byline">
        <Face face={law.by ? law.face : null} size={split ? 40 : 56} />
        <p>
          <span className="label">Today’s law in Memeostan</span><br />
          {!law.by ? "Made by the palace" : ruler?.atStake ? `Made by ${law.by}, the ruler` : `Made by ${law.by}`}
        </p>
        {law.by && !law.mine && <ReportButton kind="today" id={law.day} />}
      </div>
      <h1 id="law-title" className={[...law.text].length > 60 ? "law long" : "law"}>{law.text}</h1>
      {split ? (
        <>
          <Result state={state} />
          <div className="row spread">
            <p className="small">Voting ends in {clock}</p>
            <ShareButton what={shareToday(state)} className="btn plain" />
            <button className="btn plain" onClick={() => setOpen(false)}>Close</button>
          </div>
        </>
      ) : (
        <>
          <div className="choices">
            {(["obey", "rebel"] as const).map((side) => (
              <button key={side} className={`choice ${side}`} disabled={!!busy} onClick={() => void vote(side)}>
                {busy === side ? "…" : side}
              </button>
            ))}
          </div>
          <p className="quiet">It’s a vote. Nobody checks if you obey.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <Stakes {...state} />
          <p className="small">Voting ends in {clock}</p>
        </>
      )}
    </section>
  );
}
