"use client";

import { useState } from "react";
import type { LawView, Side } from "@/lib/game/types";

/** The next law the viewer has no comeback to. One tap on a side brings the line to beat. */
export default function Choose({ laws, onSide }: { laws: LawView[]; onSide: (law: LawView, side: Side) => void }) {
  const [skipped, setSkipped] = useState(0);
  const law = laws[skipped % laws.length];
  return (
    <section key={law.id} className="card yellow choose" aria-labelledby="choose-title">
      <p className="label">Beat another line</p>
      <h1 id="choose-title" className={[...law.law].length > 45 ? "law long" : "law"}>{law.law}</h1>
      <div className="choices">
        {(["obey", "rebel"] as const).map((side) => (
          <button key={side} className={`choice ${side}`} onClick={() => onSide(law, side)}>{side}</button>
        ))}
      </div>
      <p className="quiet">Pick a side. The other one says something, and you beat it.</p>
      {laws.length > 1 && <button className="link" onClick={() => setSkipped(skipped + 1)}>Show me another law</button>}
    </section>
  );
}
