"use client";

import { useEffect, useRef, useState } from "react";
import { liked, tally, verdict } from "@/lib/game/score";
import type { LawView, Side } from "@/lib/game/types";
import Face from "./Face";
import ReportButton from "./ReportButton";

const GUARD_MS = 450; // a double tap must not skip the result
const SWIPE_PX = 60;

type Props = {
  law: LawView;
  onJudge: (side: Side) => void;
  onNext: () => void;
  nextLabel?: string;
  anywhere?: boolean; // once judged, a tap or a swipe on the card also goes on
  focus?: boolean; // the card before this one had the focus
  onReported?: () => void;
  children?: React.ReactNode; // below the button, once judged
};

/** One law to judge: who wrote it, the law, and OBEY or REBEL. Then what others made of it. */
export default function LawCard({ law, onJudge, onNext, nextLabel = "Next", anywhere, focus, onReported, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const middle = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [height, setHeight] = useState<number>(); // kept, so that Next lands exactly where the thumb is
  const judgedAt = useRef(0);
  const touch = useRef({ x: 0, y: 0, typing: false });

  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus]);

  // The button that was tapped is gone; its place is taken by Next.
  useEffect(() => {
    if (height) next.current?.focus({ preventScroll: true });
  }, [height]);

  function judge(side: Side) {
    judgedAt.current = performance.now();
    setHeight(middle.current!.offsetHeight);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(side === "obey" ? 20 : [15, 40, 25]);
    onJudge(side);
  }
  function go() {
    if (performance.now() - judgedAt.current > GUARD_MS) onNext();
  }

  // Not while answering or with an answer half written, and not when the tap was for something else on the card.
  const loose = (e: React.SyntheticEvent) =>
    anywhere && law.side && !touch.current.typing && !e.currentTarget.querySelector("input")?.value && !(e.target as HTMLElement).closest("button, a, form");

  const told = law.side ? verdict(law, law.side) : law.judged ? `So far: ${tally(law)}.` : "Nobody has judged it yet.";
  return (
    <article
      className="card lawcard"
      aria-labelledby={`law-${law.id}`}
      onPointerDown={(e) => {
        touch.current = { x: e.clientX, y: e.clientY, typing: document.activeElement instanceof HTMLInputElement };
      }}
      onTouchEnd={(e) => {
        const { clientX, clientY } = e.changedTouches[0];
        const across = Math.abs(clientX - touch.current.x);
        if (across > SWIPE_PX && across > 2 * Math.abs(clientY - touch.current.y) && loose(e)) go();
      }}
      onClick={(e) => loose(e) && go()}
    >
      <div className="byline">
        <Face face={law.face} />
        <p><strong>{law.name}</strong>{law.mine && " (you)"}<br /><span className="small">{law.palace ? "A law from the palace" : "wants this law"}</span></p>
        {!law.palace && !law.mine && <ReportButton kind="law" id={law.id} onReported={onReported} />}
      </div>
      <div className="middle" ref={middle} style={{ minHeight: height }}>
        <h2 ref={heading} tabIndex={-1} id={`law-${law.id}`} className={[...law.text].length > 60 ? "law long" : "law"}>{law.text}</h2>
        {(law.side || law.mine) && (
          <>
            {law.side && <p className={`stamp ${law.side}`}>{law.side === "obey" ? "Obeyed" : "Rebelled"}</p>}
            <p className="verdict" role="status">{told}</p>
            {law.judged > 0 && <div className="split thin" aria-hidden="true"><div style={{ width: `${liked(law)}%` }} /></div>}
          </>
        )}
      </div>
      {law.side || law.mine ? (
        <button ref={next} className="next" onClick={go}>{nextLabel}</button>
      ) : (
        <div className="choices">
          {(["obey", "rebel"] as const).map((side) => (
            <button key={side} className={`choice ${side}`} onClick={() => judge(side)}>{side}</button>
          ))}
        </div>
      )}
      {(law.side || law.mine) && children}
    </article>
  );
}
