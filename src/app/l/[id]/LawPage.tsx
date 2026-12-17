"use client";

import { useCallback, useState } from "react";
import { shareLaw } from "@/components/game/client";
import LawCard from "@/components/game/LawCard";
import Replies from "@/components/game/Replies";
import ShareButton from "@/components/game/ShareButton";
import { Reactions } from "@/components/game/Talk";
import { useSaver } from "@/components/game/useSaver";
import type { LawView, Side } from "@/lib/game/types";

export default function LawPage({ law: initial }: { law: LawView }) {
  const [law, setLaw] = useState(initial);
  const change = useCallback((to: Partial<LawView>) => setLaw((was) => ({ ...was, ...to })), []);
  const { save, note } = useSaver(useCallback(({ judged, obey }: LawView) => change({ judged, obey }), [change]));

  function judge(side: Side) {
    save(law.id, side);
    change({ side, judged: law.judged + 1, obey: law.obey + (side === "obey" ? 1 : 0) });
  }

  return (
    <>
      <LawCard law={law} onJudge={judge} nextLabel="Judge more laws" onNext={() => window.location.assign("/")}>
        <Reactions law={law} onChange={change} />
        <ShareButton what={shareLaw(law)} className="btn plain" />
      </LawCard>
      {note && <p className="note" role="status">{note}</p>}
      <section className="card" aria-labelledby="replies-title">
        <h2 id="replies-title">Replies</h2>
        <Replies lawId={law.id} />
      </section>
    </>
  );
}
