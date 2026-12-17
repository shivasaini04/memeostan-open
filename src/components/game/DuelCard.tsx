"use client";

import { useEffect, useRef, useState } from "react";
import { ownRuling, ruling } from "@/lib/game/score";
import type { DuelView, Seat } from "@/lib/game/types";
import { buzz, shareDuel } from "./client";
import Face from "./Face";
import Line from "./Line";
import Reactions from "./Reactions";
import ReportButton from "./ReportButton";
import ShareButton from "./ShareButton";
import { useGoOn } from "./useGoOn";

type Props = {
  duel: DuelView;
  onPick: (pick: Seat) => void;
  onNext: () => void;
  onChange: (to: Partial<DuelView>) => void;
  nextLabel?: string;
  anywhere?: boolean;
  focus?: boolean; // the card before this one had the focus
  onReported?: () => void;
};

const nameOf = (duel: DuelView, seat: Seat) => {
  const { told } = duel[seat];
  const both = [duel.a, duel.b].every((o) => o.told && !o.told.who); // the jester against himself
  return told ? (told.who?.name ?? (both ? "this one" : "the palace jester")) : "";
};

/** Two comebacks to one line. Tap the funnier one; then you learn who wrote them. */
export default function DuelCard({ duel, onPick, onNext, onChange, nextLabel = "Next", anywhere, focus, onReported }: Props) {
  const { pick, mine, score, line, side } = duel;
  const heading = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [judgedHere, setJudgedHere] = useState(false);
  const { go, judged, surface } = useGoOn(!!anywhere && !!pick, onNext);

  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus]);
  useEffect(() => {
    if (judgedHere) next.current?.focus({ preventScroll: true });
  }, [judgedHere]);

  function choose(seat: Seat) {
    if (pick || mine) return;
    judged();
    setJudgedHere(true);
    buzz(20);
    onPick(seat);
  }

  const names = { a: nameOf(duel, "a"), b: nameOf(duel, "b") };
  const told = mine ? ownRuling(score!, mine, names[mine === "a" ? "b" : "a"]) : pick ? (score ? ruling(score, pick, names) : "Counting…") : "";
  const reportable = (["a", "b"] as const).filter((seat) => mine !== seat && (!duel[seat].told || duel[seat].told!.who));
  const picked = pick && duel[pick].told?.who;

  return (
    <article className="card judge" aria-labelledby={`card-${duel.id}`} {...surface}>
      <p className="lawline">{duel.law}</p>
      <Line line={line} side={side === "obey" ? "rebel" : "obey"} />
      <h2 ref={heading} tabIndex={-1} id={`card-${duel.id}`} className="ask">Which comeback is funnier?</h2>
      {(["a", "b"] as const).map((seat) => {
        const { text, told: by } = duel[seat];
        return (
          <button
            key={seat}
            type="button"
            className={`option ${side} ${pick ? (pick === seat ? "won" : "lost") : ""}`}
            aria-pressed={pick === seat}
            onClick={() => choose(seat)}
          >
            <span className={[...text].length > 60 ? "said long" : "said"}>{text}</span>
            <span className="writer">
              {by ? <Face face={by.who?.face ?? null} size={32} /> : <span className="face nobody" aria-hidden="true">?</span>}
              {by ? (
                <span>
                  <strong>{by.who?.name ?? "Palace jester"}{mine === seat && " (you)"}</strong>
                  <br />
                  {by.who ? (by.wins + by.losses ? `Won ${by.wins} of ${by.wins + by.losses} duels` : "No duels yet") : "Works for the palace"}
                </span>
              ) : <span>{pick ? "…" : "Who wrote this?"}</span>}
              {pick === seat && <span className="stamp" aria-hidden="true">Funnier</span>}
            </span>
          </button>
        );
      })}
      {(pick || mine) && (
        <div className="decide">
          <p className="verdict" role="status">{told}</p>
          <button ref={next} className="next" onClick={go}>{nextLabel}</button>
        </div>
      )}
      {picked && <Reactions id={duel.id} to={picked.name} sent={duel.reaction} onSent={(reaction) => onChange({ reaction })} />}
      <div className="row spread foot">
        {(pick || mine) && <ShareButton what={shareDuel(duel.id, line.text)} className="btn plain" />}
        {reportable.length > 0 && (
          <details>
            <summary>Report</summary>
            <div className="row">
              {reportable.map((seat) => (
                <span key={seat} className="small">{seat === "b" ? "Second" : "First"}: <ReportButton kind="comeback" id={duel.id.split("-")[seat === "b" ? 1 : 0]} onReported={onReported} /></span>
              ))}
            </div>
          </details>
        )}
      </div>
    </article>
  );
}
