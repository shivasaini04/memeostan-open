"use client";

import { useEffect, useRef, useState } from "react";
import { ruling } from "@/lib/game/score";
import type { FightView, Seat } from "@/lib/game/types";
import Bubbles, { sideOf } from "./Bubbles";
import { buzz } from "./client";
import Reactions from "./Reactions";
import ReportButton from "./ReportButton";
import { useGoOn } from "./useGoOn";
import Who from "./Who";

type Props = {
  fight: FightView;
  onPick: (pick: Seat) => void;
  onNext: () => void;
  onChange: (to: Partial<FightView>) => void;
  focus?: boolean;
  onReported?: () => void;
};

/** A finished live argument of two others: read it, say who won, see what the country thinks. */
export default function FightCard({ fight, onPick, onNext, onChange, focus, onReported }: Props) {
  const { a, b, pick, score } = fight;
  const heading = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [judgedHere, setJudgedHere] = useState(false);
  const { go, judged, surface } = useGoOn(!!pick, onNext);

  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus]);
  useEffect(() => {
    if (judgedHere) next.current?.focus({ preventScroll: true });
  }, [judgedHere]);

  function choose(seat: Seat) {
    judged();
    setJudgedHere(true);
    buzz(20);
    onPick(seat);
  }

  const names = { a: a.name, b: b.name };
  return (
    <article className="card judge" aria-labelledby={`card-${fight.id}`} {...surface}>
      <p className="label">They argued live</p>
      <h2 ref={heading} tabIndex={-1} id={`card-${fight.id}`} className="topic">{fight.law}</h2>
      <div className="versus">
        <Who person={a} side={fight.aSide} size={36} />
        <Who person={b} side={sideOf(fight, "b")} size={36} />
      </div>
      <Bubbles fight={fight} right="b" />
      <div className="decide">
        <p className="verdict" role="status">{pick ? (score ? ruling(score, pick, names) : "Counting…") : "Who won?"}</p>
        {pick ? (
          <button ref={next} className="next" onClick={go}>Next</button>
        ) : (
          <div className="choices">
            {(["a", "b"] as const).map((seat) => (
              <button key={seat} className={`choice who-won ${sideOf(fight, seat)}`} onClick={() => choose(seat)}>{names[seat]}</button>
            ))}
          </div>
        )}
      </div>
      {pick ? (
        <Reactions id={fight.id} to="both" sent={fight.reaction} onSent={(reaction) => onChange({ reaction })} />
      ) : (
        <div className="row end"><ReportButton kind="fight" id={fight.id} onReported={onReported} /></div>
      )}
    </article>
  );
}
