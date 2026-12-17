"use client";

import { useEffect, useRef } from "react";
import { liked, verdict } from "@/lib/game/score";
import type { LawView, Side } from "@/lib/game/types";
import Face from "./Face";
import ReportButton from "./ReportButton";

type Props = {
  law: LawView;
  onJudge: (side: Side, byKeyboard: boolean) => void;
  onReported?: () => void;
  focus?: boolean; // the card before this one was left with the keyboard
  children: React.ReactNode; // what to do next, once judged
};

/** One law to judge: who wrote it, the law, and OBEY or REBEL. */
export default function LawCard({ law, onJudge, onReported, focus, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);

  const open = !law.side && !law.mine;
  return (
    <article className="card lawcard" aria-labelledby={`law-${law.id}`}>
      <div className="byline">
        <Face face={law.face} />
        <p><strong>{law.name}</strong>{law.mine && " (you)"}<br /><span className="small">{law.palace ? "A law from the palace" : "wants this law"}</span></p>
        {!law.palace && !law.mine && <ReportButton kind="law" id={law.id} onReported={onReported} />}
      </div>
      <h2 ref={heading} tabIndex={-1} id={`law-${law.id}`} className={[...law.text].length > 60 ? "law long" : "law"}>{law.text}</h2>
      {open ? (
        <div className="choices">
          {(["obey", "rebel"] as const).map((side) => (
            // A key press has no click count; it must not be rushed on by a timer.
            <button key={side} className={`choice ${side}`} onClick={(e) => onJudge(side, e.detail === 0)}>{side}</button>
          ))}
        </div>
      ) : (
        <div className="judged">
          <p role="status" className={law.judged < 5 ? "verdict few" : "verdict"}>
            {!law.mine ? verdict(law) : law.judged ? `${liked(law)}% would obey` : "Nobody has judged it yet."}
          </p>
          <div className="row">{children}</div>
        </div>
      )}
    </article>
  );
}
