"use client";

import { useEffect, useState } from "react";
import type { DuelView } from "@/lib/game/types";
import { api } from "./client";
import DuelCard from "./DuelCard";
import Sheet from "./Sheet";

/** One of the viewer's own duels, over the game, so that nothing they were doing is lost. */
export default function DuelSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [duel, setDuel] = useState<DuelView | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ card: DuelView }>(`/api/game/duel?id=${id}`).then(({ card }) => setDuel(card), (err) => setError((err as Error).message));
  }, [id]);
  return (
    <Sheet title="Your duel" onClose={onClose}>
      {duel ? (
        <DuelCard duel={duel} nextLabel="Back to the game" onPick={() => {}} onNext={onClose} onChange={(to) => setDuel({ ...duel, ...to })} onReported={onClose} />
      ) : (
        <p role="status">{error || "Fetching the duel…"}</p>
      )}
    </Sheet>
  );
}
