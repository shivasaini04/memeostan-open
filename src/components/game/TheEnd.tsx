import type { GameState } from "@/lib/game/types";
import { shareToday } from "./client";
import ShareButton from "./ShareButton";
import { useLocalTime } from "./useLocalTime";

/** Everything is judged: write, or bring others, or come back. */
export default function TheEnd({ state, onWrite }: { state: GameState; onWrite: (() => void) | null }) {
  const back = useLocalTime(state.nextLawAt);
  return (
    <div className="card">
      <h2 role="status">You have judged everything there is</h2>
      <p>Each new comeback brings new duels here. Six new laws come at {back}.</p>
      {onWrite ? (
        <button className="next" onClick={onWrite}>Beat another line</button>
      ) : (
        <ShareButton what={shareToday(state)} className="next">Bring someone to beat</ShareButton>
      )}
    </div>
  );
}
