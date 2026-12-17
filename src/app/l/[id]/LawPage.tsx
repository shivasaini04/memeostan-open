"use client";

import { useState } from "react";
import { shareLaw } from "@/components/game/client";
import LawCard from "@/components/game/LawCard";
import Replies from "@/components/game/Replies";
import ShareButton from "@/components/game/ShareButton";
import { useSaver } from "@/components/game/useSaver";
import type { LawView, Side } from "@/lib/game/types";

export default function LawPage({ law: initial }: { law: LawView }) {
  const [law, setLaw] = useState(initial);
  const { save, note } = useSaver();

  function judge(side: Side) {
    save(law.id, side);
    setLaw({ ...law, side, judged: law.judged + 1, obey: law.obey + (side === "obey" ? 1 : 0) });
  }

  return (
    <>
      <LawCard law={law} onJudge={judge}><ShareButton what={shareLaw(law)} /></LawCard>
      {note && <p className="note" role="status">{note}</p>}
      <section className="card" aria-labelledby="replies-title">
        <h2 id="replies-title">Replies</h2>
        <Replies lawId={law.id} />
      </section>
    </>
  );
}
