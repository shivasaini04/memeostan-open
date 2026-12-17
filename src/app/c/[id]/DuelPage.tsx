"use client";

import { useCallback, useState } from "react";
import DuelCard from "@/components/game/DuelCard";
import { useSaver } from "@/components/game/useSaver";
import type { Card, DuelView } from "@/lib/game/types";

export default function DuelPage({ duel: initial }: { duel: DuelView }) {
  const [duel, setDuel] = useState(initial);
  const change = useCallback((to: Partial<DuelView>) => setDuel((was) => ({ ...was, ...to })), []);
  const { save, note } = useSaver(useCallback((card: Card) => {
    if (card.kind === "duel") change(card);
  }, [change]));
  return (
    <>
      <DuelCard
        duel={duel}
        onPick={(pick) => {
          save(duel.id, pick);
          change({ pick });
        }}
        onChange={change}
        nextLabel={duel.mine ? "Back to the game" : "Write a better one"}
        onNext={() => window.location.assign("/")}
      />
      {note && <p className="note" role="status">{note}</p>}
    </>
  );
}
