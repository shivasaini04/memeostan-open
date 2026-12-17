"use client";

import { useEffect, useRef, useState } from "react";
import { ruling } from "@/lib/game/score";
import { REACTIONS, type FightView, type Reaction, type Seat } from "@/lib/game/types";
import Bubbles, { sideOf } from "./Bubbles";
import { buzz, post } from "./client";
import { outcome } from "./Fight";
import ReportButton from "./ReportButton";
import Who from "./Who";

const GUARD_MS = 450; // a double tap must not skip the result
const SWIPE_PX = 60;

type Props = {
  fight: FightView;
  onPick: (pick: Seat) => void;
  onNext: () => void;
  onChange: (to: Partial<FightView>) => void;
  nextLabel?: string;
  anywhere?: boolean; // once judged, a tap or a swipe on the card also goes on
  focus?: boolean; // the card before this one had the focus
  onReported?: () => void;
  children?: React.ReactNode; // below, once judged
};

/** A finished argument of two others: read it, say who won, see what the country thinks. */
export default function JudgeCard({ fight, onPick, onNext, onChange, nextLabel = "Next", anywhere, focus, onReported, children }: Props) {
  const { a, b, pick, score } = fight;
  const heading = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const judgedAt = useRef(0);
  const touch = useRef({ x: 0, y: 0 });
  const [judgedHere, setJudgedHere] = useState(false);

  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus]);
  // The button that was tapped is gone; its place is taken by Next.
  useEffect(() => {
    if (judgedHere) next.current?.focus({ preventScroll: true });
  }, [judgedHere]);

  function choose(seat: Seat) {
    judgedAt.current = performance.now();
    setJudgedHere(true);
    buzz(20);
    onPick(seat);
  }
  function go() {
    if (performance.now() - judgedAt.current > GUARD_MS) onNext();
  }
  const loose = (e: React.SyntheticEvent) => anywhere && pick && !(e.target as HTMLElement).closest("button, a, details");

  const names = { a: a.name, b: b!.name };
  const done = pick || fight.mine || fight.end === "conceded";
  const own = fight.mine && outcome(fight, names[fight.mine === "a" ? "b" : "a"]);
  const told = own ? `${own.title}. ${own.text}` : fight.end === "conceded"
    ? `${names[score!.winner === "a" ? "b" : "a"]} gave ${names[score!.winner!]} the win.`
    : pick
      ? score ? ruling(score, pick, names) : "Counting…"
      : "Who won?";

  return (
    <article
      className="card judge"
      aria-labelledby={`fight-${fight.id}`}
      onPointerDown={(e) => {
        touch.current = { x: e.clientX, y: e.clientY };
      }}
      onTouchEnd={(e) => {
        const { clientX, clientY } = e.changedTouches[0];
        const across = Math.abs(clientX - touch.current.x);
        if (across > SWIPE_PX && across > 2 * Math.abs(clientY - touch.current.y) && loose(e)) go();
      }}
      onClick={(e) => loose(e) && go()}
    >
      <h2 ref={heading} tabIndex={-1} id={`fight-${fight.id}`} className="topic">{fight.law}</h2>
      <div className="versus">
        <Who person={a} side={fight.aSide} size={36} />
        <Who person={b!} side={sideOf(fight, "b")} size={36} />
        {pick && <p className={`stamp ${pick}`} aria-hidden="true">Your winner</p>}
      </div>
      <Bubbles fight={fight} right="b" />
      <div className="decide">
        <div className="slot" role="status">
          <p className={done ? "verdict" : "verdict ask"}>{told}</p>
          {pick && score && (
            <div className="split thin" aria-hidden="true">
              {score.forA > 0 && <div className={fight.aSide} style={{ flex: score.forA }} />}
              {score.forA < score.judged && <div className={sideOf(fight, "b")} style={{ flex: score.judged - score.forA }} />}
            </div>
          )}
        </div>
        {done ? (
          <button ref={next} className="next" onClick={go}>{nextLabel}</button>
        ) : (
          <div className="choices">
            {(["a", "b"] as const).map((seat) => (
              <button key={seat} className={`choice who-won ${sideOf(fight, seat)}`} onClick={() => choose(seat)}>{names[seat]}</button>
            ))}
          </div>
        )}
      </div>
      {pick && <Reactions fight={fight} onChange={onChange} />}
      {done && children}
      {!fight.mine && !pick && <div className="row end"><ReportButton kind="fight" id={fight.id} onReported={onReported} /></div>}
    </article>
  );
}

/** One tap to the two who argued. */
function Reactions({ fight, onChange }: { fight: FightView; onChange: (to: Partial<FightView>) => void }) {
  const [error, setError] = useState("");
  async function send(emoji: Reaction) {
    const before = fight.reaction;
    setError("");
    onChange({ reaction: emoji });
    try {
      await post("/api/game/react", { id: fight.id, emoji });
    } catch (err) {
      onChange({ reaction: before });
      setError((err as Error).message);
    }
  }
  return (
    <div className="reactions">
      <span className="small">{fight.reaction ? "Both of them see it" : "React"}</span>
      {REACTIONS.map((emoji) => (
        <button key={emoji} aria-pressed={fight.reaction === emoji} aria-label={`Send ${emoji} to both`} onClick={() => void send(emoji)}>{emoji}</button>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
