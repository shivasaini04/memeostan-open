"use client";

import type { FightView, GameState } from "@/lib/game/types";
import Face from "./Face";

function status(f: FightView): string {
  if (f.status === "waiting") return `Waiting for a ${f.aSide === "obey" ? "rebel" : "loyalist"}`;
  if (f.status === "open") return f.turn === f.mine ? "Your turn" : "Their turn";
  if (!f.score?.winner) return "Being judged";
  return f.score.winner === f.mine ? "Won" : "Lost";
}

/** What the next win brings. */
function Progress({ me, heir, ruler }: GameState) {
  if (!me || me.isRuler) return null;
  const { up, title } = me;
  if (heir?.mine) return <p>You are ahead. <strong>{!ruler ? "Stay ahead until midnight UTC and the throne is yours." : ruler.atStake ? "If rebels win today, the throne is yours." : "No rebel won more today."}</strong></p>;
  return (
    <p>
      {up
        ? <><strong>{up.wins} more {up.wins === 1 ? "win" : "wins"}</strong> and you are {/^[AO]/.test(up.title) ? "an" : "a"} {up.title}.</>
        : <>You are a {title}.</>}
      {heir && ` ${heir.name} is next in line with ${heir.wins} ${heir.wins === 1 ? "win" : "wins"}.`}
    </p>
  );
}

/** The viewer's other arguments, one tap away, and how far they have risen. */
export default function Mine({ state, except, onOpen }: { state: GameState; except?: string; onOpen: (id: string) => void }) {
  const rank = (f: FightView) => (f.status === "open" && f.turn === f.mine ? 0 : f.status === "over" ? 2 : 1);
  const fights = state.fights.filter((f) => f.id !== except && f.end !== "left" && f.end !== "day").sort((x, y) => rank(x) - rank(y)).slice(0, 6);
  return (
    <section className="mine" aria-label="Your arguments">
      <Progress {...state} />
      {fights.map((f) => {
        const them = f.mine === "a" ? f.b : f.a;
        const turn = rank(f) === 0;
        return (
          <button key={f.id} className={`slim row-fight ${turn ? "turn" : ""}`} onClick={() => onOpen(f.id)}>
            {them ? <Face face={them.face} size={36} /> : <span className="face nobody" aria-hidden="true">?</span>}
            <span>
              <strong>{them?.name ?? "Your opening line"}</strong>
              <span className="clip">{f.law}</span>
            </span>
            <strong className="state">{status(f)}</strong>
          </button>
        );
      })}
    </section>
  );
}
