"use client";

import { useState } from "react";
import type { GameState } from "@/lib/game/types";
import { shareLaw } from "./client";
import Face from "./Face";
import Replies from "./Replies";
import ShareButton from "./ShareButton";
import Sheet from "./Sheet";

/** How strangers are judging the viewer's own law. Game keeps it fresh. */
export default function YourLaw({ law, face }: { law: NonNullable<GameState["myLaw"]>; face: string }) {
  const [open, setOpen] = useState(false);
  const [written, setWritten] = useState(0); // replies sent from here, until the next refresh
  const replies = Math.max(law.replies, written);

  return (
    <section className="card green yourlaw" aria-labelledby="your-law">
      <div className="byline">
        <Face face={face} />
        <p><span className="label">Your law</span><br /><strong id="your-law">{law.text}</strong></p>
      </div>
      {law.hidden ? (
        <p>It was taken down after reports, so it cannot win.</p>
      ) : (
        <>
          <p className="count" role="status">
            {law.judged
              ? `${law.judged} ${law.judged === 1 ? "stranger" : "strangers"} judged your law. ${law.percent}% would obey. `
              : "No stranger has judged it yet. It is going round now. "}
            {replies > 0 && `${replies} ${replies === 1 ? "reply" : "replies"}.`}
          </p>
          <div className="row">
            <button className="btn plain" onClick={() => setOpen(true)}>Replies ({replies})</button>
            <ShareButton what={shareLaw({ ...law, mine: true })}>Share your law</ShareButton>
          </div>
        </>
      )}
      {open && <Sheet title="Replies" onClose={() => setOpen(false)}><p><strong>{law.text}</strong></p><Replies lawId={law.id} onCount={setWritten} /></Sheet>}
    </section>
  );
}
