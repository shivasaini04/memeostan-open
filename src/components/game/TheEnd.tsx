import type { GameState } from "@/lib/game/types";
import { shareToday } from "./client";
import ShareButton from "./ShareButton";
import { useLocalTime } from "./useLocalTime";

/** Everything is judged: write, or bring others, or come back. */
export default function TheEnd({ state, onWrite }: { state: GameState; onWrite: (() => void) | null }) {
  const back = useLocalTime(state.nextLawAt);
  return (
    <div className="card the-end">
      <h2 role="status">You have seen every comeback</h2>
      <p>No repeats here. The next one shows up as soon as somebody writes it. Six new laws come at {back}.</p>
      {onWrite ? (
        <button className="next" onClick={onWrite}>Beat another line</button>
      ) : (
        <ShareButton what={shareToday(state)} className="next">Bring someone to beat</ShareButton>
      )}
    </div>
  );
}
