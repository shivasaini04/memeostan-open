"use client";

import { useCallback, useState } from "react";
import { shareFight } from "@/components/game/client";
import JudgeCard from "@/components/game/JudgeCard";
import ShareButton from "@/components/game/ShareButton";
import { useSaver } from "@/components/game/useSaver";
import type { FightView } from "@/lib/game/types";

export default function FightPage({ fight: initial }: { fight: FightView }) {
  const [fight, setFight] = useState(initial);
  const change = useCallback((to: Partial<FightView>) => setFight((was) => ({ ...was, ...to })), []);
  const { save, note } = useSaver(useCallback(({ score }: FightView) => change({ score }), [change]));
  return (
    <>
      <JudgeCard
        fight={fight}
        onPick={(pick) => {
          save(fight.id, pick);
          change({ pick });
        }}
        onChange={change}
        nextLabel="Argue yourself"
        onNext={() => window.location.assign("/")}
      >
        <ShareButton what={shareFight(fight)} className="btn plain" />
      </JudgeCard>
      {note && <p className="note" role="status">{note}</p>}
    </>
  );
}
