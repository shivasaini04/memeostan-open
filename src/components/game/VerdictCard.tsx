"use client";

import { useEffect, useRef } from "react";
import type { MemeView } from "@/lib/game/types";
import { share } from "./client";

export default function VerdictCard({ meme }: { meme: MemeView }) {
  const card = useRef<HTMLElement>(null);
  const rebel = meme.side === "REBEL";

  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <section ref={card} tabIndex={-1} className={`card ${rebel ? "red" : "green"}`} aria-labelledby="verdict-title">
      <h2 id="verdict-title" className="verdict">{meme.side}</h2>
      <p>{rebel ? "The palace has noted your name." : "A model citizen. Suspicious."}</p>
      <p className="quote">“{meme.caption}”</p>
      <p className="small">Decree: {meme.law}</p>
      <div className="row">
        <button className="btn grow" onClick={() => void share(meme)}>Share</button>
        <a className="btn plain" href={`/m/${meme.id}`}>View meme</a>
      </div>
    </section>
  );
}
